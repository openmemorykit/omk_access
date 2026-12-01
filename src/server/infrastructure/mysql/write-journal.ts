import type { KvpStore } from '@openmemorykit/core/shared'
import * as v from 'valibot'
import type { Result } from '../../../shared/result'
import { WriteOperationSchema, type WriteOperation } from './write-operation'

export const JOURNAL_PREFIX = 'pending:'

export interface JournalEntry {
  readonly key: string
  readonly number: number
  readonly operation: WriteOperation
}

export interface WriteJournal {
  append(operation: WriteOperation): string
  remove(key: string): void
}

const ENTRY_NUMBER = /^[1-9]\d*$/
const NO_ENTRY_NUMBER = 0

function unreadable(key: string): Error {
  return new Error(`Unreadable value in the KVP, key ${key}`)
}

function parsedJson(text: string | null): unknown {
  try {
    return JSON.parse(text ?? '')
  } catch {
    return undefined
  }
}

function readEntry(store: KvpStore, key: string): JournalEntry | null {
  const suffix = key.slice(JOURNAL_PREFIX.length)
  const number = Number(suffix)
  if (!ENTRY_NUMBER.test(suffix) || !Number.isSafeInteger(number)) return null
  const checked = v.safeParse(WriteOperationSchema, parsedJson(store.getString(key)))
  return checked.success ? { key, number, operation: checked.output } : null
}

export function readJournal(store: KvpStore): Result<readonly JournalEntry[], Error> {
  const entries: JournalEntry[] = []
  for (const key of store.keysWithPrefix(JOURNAL_PREFIX)) {
    const entry = readEntry(store, key)
    if (entry === null) return { ok: false, error: unreadable(key) }
    entries.push(entry)
  }
  return { ok: true, value: entries.sort((first, second) => first.number - second.number) }
}

export function createWriteJournal(store: KvpStore, entriesLeft: readonly JournalEntry[]): WriteJournal {
  let lastNumber = Math.max(NO_ENTRY_NUMBER, ...entriesLeft.map((entry) => entry.number))
  return {
    append(operation) {
      const key = `${JOURNAL_PREFIX}${lastNumber + 1}`
      store.setString(key, JSON.stringify(operation))
      lastNumber += 1
      return key
    },
    remove: (key) => { store.delete(key) },
  }
}

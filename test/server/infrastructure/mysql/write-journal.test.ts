import { createFivemKvpStore } from '@openmemorykit/core/server'
import { createKvpFake, installNatives, type KvpFake, type NativeRecorder } from '@openmemorykit/core/testing'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { JOURNAL_PREFIX, createWriteJournal, readJournal } from '../../../../src/server/infrastructure/mysql/write-journal'
import { WriteKind, type WriteOperation } from '../../../../src/server/infrastructure/mysql/write-operation'
import { LICENSE_IDENTIFIER, OTHER_LICENSE, recordOf } from '../../../support/fake-ports'

let kvp: KvpFake
let natives: NativeRecorder

beforeEach(() => {
  kvp = createKvpFake()
  natives = installNatives(kvp.natives)
})

afterEach(() => natives.restore())

const SAVE: WriteOperation = { kind: WriteKind.SaveRecord, record: recordOf(LICENSE_IDENTIFIER) }
const DELETE: WriteOperation = { kind: WriteKind.DeleteRecord, identifier: OTHER_LICENSE }
const SETTINGS: WriteOperation = { kind: WriteKind.SaveSettings, settings: { whitelistEnabled: true, queueEnabled: false } }

function readOperations(): readonly WriteOperation[] {
  const journal = readJournal(createFivemKvpStore())
  if (!journal.ok) throw journal.error
  return journal.value.map((entry) => entry.operation)
}

describe('write journal', () => {
  it('writes each operation at once under pending:<growing number>, as JSON', () => {
    const journal = createWriteJournal(createFivemKvpStore(), [])
    expect(journal.append(SAVE)).toBe(`${JOURNAL_PREFIX}1`)
    expect(journal.append(DELETE)).toBe(`${JOURNAL_PREFIX}2`)
    expect(JSON.parse(kvp.getString('pending:1') ?? '')).toEqual(SAVE)
    expect(readOperations()).toEqual([SAVE, DELETE])
  })

  it('removes an entry once its write is confirmed', () => {
    const journal = createWriteJournal(createFivemKvpStore(), [])
    const key = journal.append(SAVE)
    journal.remove(key)
    expect(kvp.getString(key)).toBeNull()
  })

  it('reads the entries in their number order, 10 after 9', () => {
    kvp.setString('pending:10', JSON.stringify(SETTINGS))
    kvp.setString('pending:9', JSON.stringify(DELETE))
    kvp.setString('pending:2', JSON.stringify(SAVE))
    expect(readOperations()).toEqual([SAVE, DELETE, SETTINGS])
  })

  it('numbers new entries after the highest one left in the KVP', () => {
    kvp.setString('pending:7', JSON.stringify(SAVE))
    const store = createFivemKvpStore()
    const entries = readJournal(store)
    expect(createWriteJournal(store, entries.ok ? entries.value : []).append(DELETE)).toBe('pending:8')
  })

  it('ignores the other keys of the KVP', () => {
    kvp.setString(`player:${LICENSE_IDENTIFIER}`, '{}')
    kvp.setString('settings', '{}')
    expect(readOperations()).toEqual([])
  })

  it('refuses an entry that disappears between the listing and the reading', () => {
    const store = { ...createFivemKvpStore(), keysWithPrefix: () => ['pending:1'], getString: () => null }
    const journal = readJournal(store)
    expect(journal.ok ? '' : journal.error.message).toBe('Unreadable value in the KVP, key pending:1')
  })

  it.each([
    ['a value that is not JSON', 'pending:1', '{'],
    ['an unknown operation', 'pending:1', JSON.stringify({ kind: 'dropTable' })],
    ['a record that does not fit the columns', 'pending:1', JSON.stringify({ ...SAVE, record: recordOf(LICENSE_IDENTIFIER, { label: 'a'.repeat(33) }) })],
    ['a key without a number', 'pending:x', JSON.stringify(SAVE)],
    ['a key numbered 0', 'pending:0', JSON.stringify(SAVE)],
  ])('refuses %s', (_case, key, value) => {
    kvp.setString(key, value)
    const journal = readJournal(createFivemKvpStore())
    expect(journal.ok ? '' : journal.error.message).toBe(`Unreadable value in the KVP, key ${key}`)
  })
})

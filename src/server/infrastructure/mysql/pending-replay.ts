import type { KvpStore } from '@openmemorykit/core/shared'
import { SqlCallTimeout, type SqlClient, type SqlLateOutcome, type SqlStatement } from '../../application/ports'
import { errorText } from '../error-text'
import type { Say } from '../pending-list'
import { kvpHoldsData } from './kvp-holds-data'
import { SELECT_SETTINGS, statementOf } from './mysql-statements'
import { tablesHoldNoRow } from './read-tables'
import type { JournalEntry } from './write-journal'

export interface PendingReplayParts {
  readonly store: KvpStore
  readonly sql: SqlClient
  readonly say: Say
}

export function eraseKeys(store: KvpStore, keys: readonly string[], say: Say): boolean {
  for (const key of keys) {
    try {
      store.delete(key)
    } catch (error) {
      say('storage.pendingKeyStuck', { key, error: errorText(error) })
      return false
    }
  }
  return true
}

async function executeAwaitingLate({ sql, say }: PendingReplayParts, statement: SqlStatement): Promise<SqlLateOutcome> {
  try {
    return { ok: true, value: await sql.execute(statement) }
  } catch (error) {
    if (!(error instanceof SqlCallTimeout)) return { ok: false, error }
    say('storage.pendingSlow')
    return error.lateOutcome
  }
}

async function replayedAll(parts: PendingReplayParts, entries: readonly JournalEntry[]): Promise<boolean> {
  for (const [index, entry] of entries.entries()) {
    const outcome = await executeAwaitingLate(parts, statementOf(entry.operation))
    if (!outcome.ok) {
      parts.say('storage.pendingStopped', { left: entries.length - index, error: errorText(outcome.error) })
      return false
    }
    if (!eraseKeys(parts.store, [entry.key], parts.say)) return false
  }
  return true
}

async function sayWhatComesNext({ store, sql, say }: PendingReplayParts): Promise<void> {
  if (await tablesHoldNoRow(sql)) return say(kvpHoldsData(store) ? 'storage.pendingReplayedRemovalsCopy' : 'storage.pendingReplayedRemovalsEmpty')
  if ((await sql.query(SELECT_SETTINGS)).length === 0) say('storage.pendingReplayWhitelistOff')
}

export async function replayPending(parts: PendingReplayParts, entries: readonly JournalEntry[]): Promise<void> {
  if (!(await replayedAll(parts, entries))) return
  parts.say('storage.pendingReplayed', { count: entries.length })
  await sayWhatComesNext(parts)
}

import type { KvpStore } from '@openmemorykit/core/shared'
import { SqlCallTimeout, type SqlClient, type SqlLateOutcome, type SqlStatement } from '../../application/ports'
import { errorText } from '../error-text'
import { holdsSettings, type Say } from '../pending-list'
import { kvpHoldsData } from './kvp-holds-data'
import { statementOf } from './mysql-statements'
import type { JournalEntry } from './write-journal'
import { WriteKind } from './write-operation'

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

function sayWhatComesNext({ store, say }: PendingReplayParts, entries: readonly JournalEntry[]): void {
  const removalsOnly = entries.every((entry) => entry.operation.kind === WriteKind.DeleteRecord)
  if (removalsOnly) return say(kvpHoldsData(store) ? 'storage.pendingReplayedRemovalsCopy' : 'storage.pendingReplayedRemovalsEmpty')
  if (!holdsSettings(entries)) say('storage.pendingReplayWhitelistOff')
}

export async function replayPending(parts: PendingReplayParts, entries: readonly JournalEntry[]): Promise<void> {
  if (!(await replayedAll(parts, entries))) return
  parts.say('storage.pendingReplayed', { count: entries.length })
  sayWhatComesNext(parts, entries)
}

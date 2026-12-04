import type { KvpStore } from '@openmemorykit/core/shared'
import type { AccessLog, AccessRepository, PendingJournalView, SqlClient, StoredRecords, Timer, WriteBacklog } from '../application/ports'
import type { AccessSettings, PlayerRecord } from '../domain/player-record'
import { kvpHoldsData } from './mysql/kvp-holds-data'
import { createTables, isEmpty, readTables, tablesHoldNoRow } from './mysql/read-tables'
import { replayJournal } from './mysql/replay-journal'
import { createWriteJournal, readJournal, type JournalEntry, type JournalReading } from './mysql/write-journal'
import { WriteKind } from './mysql/write-operation'
import { createWriteQueue, type WriteQueue } from './mysql/write-queue'
import { refusedRepository } from './refused-repository'
import { StartState, type StartStateHolder } from './start-state'

export type MysqlAccessRepository = AccessRepository & WriteBacklog & StartStateHolder

export const COPY_NEEDED_ERROR = 'the MySQL tables are empty while the KVP holds data: copy the KVP first'
export const PENDING_ON_EMPTY_TABLES_ERROR = 'the MySQL tables are empty while the pending: journal holds writes: see omk_access storage pending'
export const PENDING_UNREADABLE_ERROR = 'the pending: journal holds unreadable keys: see omk_access storage pending'

function liveRepository(stored: StoredRecords, queue: WriteQueue): MysqlAccessRepository {
  let records: ReadonlyMap<string, PlayerRecord> = new Map(stored.records.map((record) => [record.identifier, record]))
  let settings: AccessSettings | null = stored.settings
  return {
    load: () => ({ records: [...records.values()], settings }),
    saveRecord(record) {
      queue.write({ kind: WriteKind.SaveRecord, record })
      records = new Map(records).set(record.identifier, record)
    },
    deleteRecord(identifier) {
      queue.write({ kind: WriteKind.DeleteRecord, identifier })
      const kept = new Map(records)
      kept.delete(identifier)
      records = kept
    },
    saveSettings(saved) {
      queue.write({ kind: WriteKind.SaveSettings, settings: saved })
      settings = saved
    },
    pendingWrites: () => queue.size(),
    startState: StartState.Open,
  }
}

function journalViewOf(entries: readonly JournalEntry[], kvp: KvpStore): PendingJournalView {
  return {
    count: entries.length,
    settingsIncluded: entries.some((entry) => entry.operation.kind === WriteKind.SaveSettings),
    kvpHoldsData: kvpHoldsData(kvp),
  }
}

async function refusalForJournal(sql: SqlClient, kvp: KvpStore, log: AccessLog, { entries, unreadableKeys }: JournalReading): Promise<MysqlAccessRepository | null> {
  if (unreadableKeys.length > 0) {
    log.storagePendingUnreadable(unreadableKeys.length, entries.length)
    return refusedRepository(new Error(PENDING_UNREADABLE_ERROR), StartState.PendingUnreadable)
  }
  if (entries.length === 0 || !(await tablesHoldNoRow(sql))) return null
  log.storagePendingOnEmptyTables(journalViewOf(entries, kvp))
  return refusedRepository(new Error(PENDING_ON_EMPTY_TABLES_ERROR), StartState.PendingOnEmptyTables)
}

export async function createMysqlAccessRepository(sql: SqlClient, kvp: KvpStore, timer: Timer, log: AccessLog): Promise<MysqlAccessRepository> {
  await createTables(sql)
  const reading = readJournal(kvp)
  const refusal = await refusalForJournal(sql, kvp, log, reading)
  if (refusal !== null) return refusal
  const journal = createWriteJournal(kvp, reading.entries)
  await replayJournal(sql, reading.entries, journal)
  const stored = await readTables(sql)
  if (!stored.ok) return refusedRepository(stored.error, StartState.Refused)
  if (isEmpty(stored.value) && kvpHoldsData(kvp)) {
    log.storageCopyNeeded()
    return refusedRepository(new Error(COPY_NEEDED_ERROR), StartState.Refused)
  }
  return liveRepository(stored.value, createWriteQueue({ sql, journal, timer, log }))
}

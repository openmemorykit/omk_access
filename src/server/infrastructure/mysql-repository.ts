import type { KvpStore } from '@openmemorykit/core/shared'
import { NO_PENDING_WRITES, type AccessLog, type AccessRepository, type SqlClient, type StoredRecords, type Timer, type WriteBacklog } from '../application/ports'
import type { AccessSettings, PlayerRecord } from '../domain/player-record'
import { kvpHoldsData } from './mysql/kvp-holds-data'
import { createTables, isEmpty, readTables } from './mysql/read-tables'
import { replayJournal } from './mysql/replay-journal'
import { createWriteJournal, readJournal } from './mysql/write-journal'
import { WriteKind } from './mysql/write-operation'
import { createWriteQueue, type WriteQueue } from './mysql/write-queue'

export type MysqlAccessRepository = AccessRepository & WriteBacklog

export const COPY_NEEDED_ERROR = 'the MySQL tables are empty while the KVP holds data: copy the KVP first'

function unreadableRepository(error: Error): MysqlAccessRepository {
  const refuse = (): never => { throw error }
  return { load: refuse, saveRecord: refuse, deleteRecord: refuse, saveSettings: refuse, pendingWrites: () => NO_PENDING_WRITES }
}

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
  }
}

export async function createMysqlAccessRepository(sql: SqlClient, kvp: KvpStore, timer: Timer, log: AccessLog): Promise<MysqlAccessRepository> {
  await createTables(sql)
  const entries = readJournal(kvp)
  if (!entries.ok) return unreadableRepository(entries.error)
  const journal = createWriteJournal(kvp, entries.value)
  await replayJournal(sql, entries.value, journal)
  const stored = await readTables(sql)
  if (!stored.ok) return unreadableRepository(stored.error)
  if (isEmpty(stored.value) && kvpHoldsData(kvp)) {
    log.storageCopyNeeded()
    return unreadableRepository(new Error(COPY_NEEDED_ERROR))
  }
  return liveRepository(stored.value, createWriteQueue({ sql, journal, timer, log }))
}

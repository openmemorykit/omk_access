import type { KvpStore } from '@openmemorykit/core/shared'
import { NO_PENDING_WRITES, type AccessLog, type AccessRepository, type SqlClient, type Timer, type WriteBacklog } from '../application/ports'
import { createKvpAccessRepository } from './kvp-repository'
import { createMysqlAccessRepository } from './mysql-repository'
import { refusedRepository } from './refused-repository'
import { StartState, type StartStateHolder } from './start-state'
import { StorageKind } from './storage-kind'

export const MYSQL_START_WAIT_MS = 30_000
export const MYSQL_START_POLL_MS = 500
export const DATABASE_NEVER_STARTED = 'oxmysql did not start within the wait'
export const UNKNOWN_STORAGE_KIND_ERROR = 'omk_access_storage has an unknown value'

export type StorageRepository = AccessRepository & WriteBacklog & StartStateHolder

export interface StorageAdapters {
  readonly store: KvpStore
  readonly sql: SqlClient
  readonly timer: Timer
}

function waitForDatabase(sql: SqlClient, timer: Timer, log: AccessLog): Promise<void> {
  if (sql.ready()) return Promise.resolve()
  log.storageWait(MYSQL_START_WAIT_MS)
  return new Promise((resolve, reject) => {
    let waitedMs = 0
    const check = (): void => {
      waitedMs += MYSQL_START_POLL_MS
      if (sql.ready()) resolve()
      else if (waitedMs >= MYSQL_START_WAIT_MS) reject(new Error(DATABASE_NEVER_STARTED))
      else timer.after(MYSQL_START_POLL_MS, check)
    }
    timer.after(MYSQL_START_POLL_MS, check)
  })
}

export async function openRepository(kind: StorageKind, { store, sql, timer }: StorageAdapters, log: AccessLog): Promise<StorageRepository> {
  if (kind === StorageKind.Unknown) return refusedRepository(new Error(UNKNOWN_STORAGE_KIND_ERROR), StartState.Refused)
  if (kind === StorageKind.Kvp) return { ...createKvpAccessRepository(store), pendingWrites: () => NO_PENDING_WRITES, startState: StartState.Open }
  await waitForDatabase(sql, timer, log)
  return createMysqlAccessRepository(sql, store, timer, log)
}

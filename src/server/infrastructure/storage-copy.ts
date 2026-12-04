import type { KvpStore, ValueOf } from '@openmemorykit/core/shared'
import { ActorKind, SqlCallTimeout, type Actor, type SqlClient, type StoredRecords } from '../application/ports'
import { DEFAULT_SETTINGS } from '../domain/player-record'
import { errorText } from './error-text'
import { createKvpAccessRepository } from './kvp-repository'
import { recordFitsColumns } from './mysql/mysql-rows'
import { SELECT_ANY_RECORD, upsertRecordStatement, upsertSettingsStatement } from './mysql/mysql-statements'
import { createTables } from './mysql/read-tables'
import { JOURNAL_PREFIX } from './mysql/write-journal'
import type { StorageFreeze } from './storage-freeze'
import { StorageKind } from './storage-kind'

export const CopyOutcome = {
  Done: 'done',
  RefusedPlayer: 'refusedPlayer',
  RefusedAlreadyMysql: 'refusedAlreadyMysql',
  RefusedNoDatabase: 'refusedNoDatabase',
  RefusedFrozen: 'refusedFrozen',
  RefusedNotEmpty: 'refusedNotEmpty',
  RefusedPendingWrites: 'refusedPendingWrites',
  RefusedTooLong: 'refusedTooLong',
  Failed: 'failed',
  Unknown: 'unknown',
} as const
export type CopyOutcome = ValueOf<typeof CopyOutcome>

export type PlainOutcome = Exclude<CopyOutcome, typeof CopyOutcome.Done | typeof CopyOutcome.RefusedTooLong | typeof CopyOutcome.Failed>

export type CopyReport =
  | { readonly outcome: typeof CopyOutcome.Done, readonly count: number }
  | { readonly outcome: typeof CopyOutcome.RefusedTooLong, readonly identifier: string }
  | { readonly outcome: typeof CopyOutcome.Failed, readonly error: string }
  | { readonly outcome: PlainOutcome }

export interface StorageCopyParts {
  readonly kind: StorageKind
  readonly sql: SqlClient
  readonly store: KvpStore
  readonly freeze: StorageFreeze
}

export const TRANSACTION_ROLLED_BACK = 'the transaction was rolled back'

const OUTCOMES_KEEPING_THE_FREEZE: ReadonlySet<CopyOutcome> = new Set([CopyOutcome.Done, CopyOutcome.Unknown])

function refusalBeforeCopy({ kind, sql, store, freeze }: StorageCopyParts, actor: Actor): CopyReport | null {
  if (actor.kind !== ActorKind.Console) return { outcome: CopyOutcome.RefusedPlayer }
  if (kind === StorageKind.Mysql) return { outcome: CopyOutcome.RefusedAlreadyMysql }
  if (!sql.ready()) return { outcome: CopyOutcome.RefusedNoDatabase }
  if (freeze.isFrozen()) return { outcome: CopyOutcome.RefusedFrozen }
  if (store.keysWithPrefix(JOURNAL_PREFIX).length > 0) return { outcome: CopyOutcome.RefusedPendingWrites }
  return null
}

async function insertAll(sql: SqlClient, stored: StoredRecords): Promise<CopyReport> {
  const statements = [...stored.records.map(upsertRecordStatement), upsertSettingsStatement(stored.settings ?? DEFAULT_SETTINGS)]
  try {
    const committed = await sql.transaction(statements)
    return committed ? { outcome: CopyOutcome.Done, count: stored.records.length } : { outcome: CopyOutcome.Failed, error: TRANSACTION_ROLLED_BACK }
  } catch (error) {
    if (error instanceof SqlCallTimeout) return { outcome: CopyOutcome.Unknown }
    throw error
  }
}

async function copyWhileFrozen({ sql, store }: StorageCopyParts): Promise<CopyReport> {
  const stored = createKvpAccessRepository(store).load()
  const tooLong = stored.records.find((record) => !recordFitsColumns(record))
  if (tooLong !== undefined) return { outcome: CopyOutcome.RefusedTooLong, identifier: tooLong.identifier }
  await createTables(sql)
  if ((await sql.query(SELECT_ANY_RECORD)).length > 0) return { outcome: CopyOutcome.RefusedNotEmpty }
  return insertAll(sql, stored)
}

function failure(error: unknown): CopyReport {
  return { outcome: CopyOutcome.Failed, error: error instanceof Error ? error.message : errorText(error) }
}

export async function copyKvpToMysql(parts: StorageCopyParts, actor: Actor): Promise<CopyReport> {
  const refusal = refusalBeforeCopy(parts, actor)
  if (refusal !== null) return refusal
  parts.freeze.freeze()
  const report = await copyWhileFrozen(parts).catch(failure)
  if (!OUTCOMES_KEEPING_THE_FREEZE.has(report.outcome)) parts.freeze.thaw()
  return report
}


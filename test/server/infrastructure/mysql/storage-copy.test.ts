import { beforeEach, describe, expect, it } from 'vitest'
import { ActorKind, type Actor } from '../../../../src/server/application/ports'
import { RecordSql, upsertRecordStatement, upsertSettingsStatement } from '../../../../src/server/infrastructure/mysql/mysql-statements'
import { CREATE_TABLE_STATEMENTS } from '../../../../src/server/infrastructure/mysql/mysql-tables'
import { CopyOutcome, TRANSACTION_ROLLED_BACK, copyKvpToMysql, type StorageCopyParts } from '../../../../src/server/infrastructure/storage-copy'
import { createStorageFreeze, type StorageFreeze } from '../../../../src/server/infrastructure/storage-freeze'
import { StorageKind } from '../../../../src/server/infrastructure/storage-kind'
import { LICENSE_IDENTIFIER, START, THIRD_LICENSE, OTHER_LICENSE, recordOf } from '../../../support/fake-ports'
import { createFakeSqlClient, SqlMethod, TransactionAnswer, type FakeSqlClient } from '../../../support/fake-sql-client'
import { createMemoryKvp, type MemoryKvp } from '../../../support/memory-kvp'

const CONSOLE: Actor = { kind: ActorKind.Console }
const ADMIN_PLAYER: Actor = { kind: ActorKind.Player, source: 3, name: 'Admin' }
const SETTINGS = { whitelistEnabled: true, queueEnabled: true }

let sql: FakeSqlClient
let store: MemoryKvp
let freeze: StorageFreeze
let parts: StorageCopyParts

function storeRecord(identifier: string, label = 'Alex'): void {
  store.values.set(`player:${identifier}`, JSON.stringify({ label, allowed: true, priority: null, addedBy: 'console', addedAt: START }))
}

beforeEach(() => {
  sql = createFakeSqlClient()
  sql.started = true
  store = createMemoryKvp()
  freeze = createStorageFreeze()
  parts = { kind: StorageKind.Kvp, sql, store, freeze }
  ;[LICENSE_IDENTIFIER, OTHER_LICENSE, THIRD_LICENSE].forEach((identifier) => { storeRecord(identifier) })
  store.values.set('settings', JSON.stringify(SETTINGS))
})

describe('copy of the KVP to MySQL: refusals before anything', () => {
  it.each([
    ['from a player, even one with the admin right', () => copyKvpToMysql(parts, ADMIN_PLAYER), CopyOutcome.RefusedPlayer],
    ['when the storage is already mysql', () => copyKvpToMysql({ ...parts, kind: StorageKind.Mysql }, CONSOLE), CopyOutcome.RefusedAlreadyMysql],
    ['when oxmysql is not started', () => { sql.started = false; return copyKvpToMysql(parts, CONSOLE) }, CopyOutcome.RefusedNoDatabase],
    ['while a copy already froze the storage', () => { freeze.freeze(); return copyKvpToMysql(parts, CONSOLE) }, CopyOutcome.RefusedFrozen],
  ])('is refused %s, without a call to the database', async (_case, copy, outcome) => {
    expect(await copy()).toEqual({ outcome })
    expect(sql.calls).toEqual([])
    expect(freeze.isFrozen()).toBe(outcome === CopyOutcome.RefusedFrozen)
  })

  it('is refused before any call when a KVP record does not fit the columns, and lifts the freeze', async () => {
    storeRecord(OTHER_LICENSE, 'a'.repeat(33))
    expect(await copyKvpToMysql(parts, CONSOLE)).toEqual({ outcome: CopyOutcome.RefusedTooLong, identifier: OTHER_LICENSE })
    expect(sql.calls).toEqual([])
    expect(freeze.isFrozen()).toBe(false)
  })

  it('is refused while the KVP holds a pending: write journal, without a call to the database or a freeze', async () => {
    store.values.set('pending:1', JSON.stringify({ kind: 'saveSettings', settings: { whitelistEnabled: false, queueEnabled: false } }))
    expect(await copyKvpToMysql(parts, CONSOLE)).toEqual({ outcome: CopyOutcome.RefusedPendingWrites })
    expect(sql.calls).toEqual([])
    expect(freeze.isFrozen()).toBe(false)
  })

  it('is refused when omk_access_records already holds a row, and lifts the freeze', async () => {
    sql.database.records.set('license:0000000000000000000000000000000000000009', { identifier: 'x' })
    expect(await copyKvpToMysql(parts, CONSOLE)).toEqual({ outcome: CopyOutcome.RefusedNotEmpty })
    expect(sql.sqlOf(SqlMethod.Query)).toEqual([RecordSql.SelectAny])
    expect(sql.sqlOf(SqlMethod.Transaction)).toEqual([])
    expect(freeze.isFrozen()).toBe(false)
  })
})

describe('copy of the KVP to MySQL: the copy', () => {
  it('creates the tables, then copies 3 records and the settings in a single transaction, and keeps the freeze', async () => {
    const before = new Map(store.values)
    expect(await copyKvpToMysql(parts, CONSOLE)).toEqual({ outcome: CopyOutcome.Done, count: 3 })
    expect(sql.sqlOf(SqlMethod.Execute)).toEqual(CREATE_TABLE_STATEMENTS.map((statement) => statement.sql))
    const transactions = sql.calls.filter((call) => call.method === SqlMethod.Transaction)
    expect(transactions).toHaveLength(1)
    expect(transactions[0]?.statements).toEqual([
      ...[LICENSE_IDENTIFIER, OTHER_LICENSE, THIRD_LICENSE].map((identifier) => upsertRecordStatement(recordOf(identifier, { label: 'Alex' }))),
      upsertSettingsStatement(SETTINGS),
    ])
    expect(sql.database.records.size).toBe(3)
    expect(freeze.isFrozen()).toBe(true)
    expect(store.values).toEqual(before)
  })

  it('copies the default settings when the KVP has none', async () => {
    store.values.delete('settings')
    await copyKvpToMysql(parts, CONSOLE)
    expect(sql.statements().at(-1)).toEqual(upsertSettingsStatement({ whitelistEnabled: false, queueEnabled: false }))
  })

  it('fails when the transaction answers false, keeps the KVP intact and lifts the freeze', async () => {
    sql.transactionAnswer = TransactionAnswer.Refuse
    const before = new Map(store.values)
    expect(await copyKvpToMysql(parts, CONSOLE)).toEqual({ outcome: CopyOutcome.Failed, error: TRANSACTION_ROLLED_BACK })
    expect(store.values).toEqual(before)
    expect(freeze.isFrozen()).toBe(false)
  })

  it('fails with the error when the tables cannot be created, and lifts the freeze', async () => {
    sql.executeFailures.push('CREATE command denied')
    expect(await copyKvpToMysql(parts, CONSOLE)).toEqual({ outcome: CopyOutcome.Failed, error: 'CREATE command denied' })
    expect(freeze.isFrozen()).toBe(false)
  })

  it('fails when the KVP is unreadable, and lifts the freeze', async () => {
    store.values.set('settings', '{')
    expect(await copyKvpToMysql(parts, CONSOLE)).toEqual({ outcome: CopyOutcome.Failed, error: 'Unreadable value in the KVP, key settings' })
    expect(freeze.isFrozen()).toBe(false)
  })

  it('fails with the error when the transaction call itself fails, and lifts the freeze', async () => {
    sql.transactionAnswer = TransactionAnswer.Fail
    expect(await copyKvpToMysql(parts, CONSOLE)).toEqual({ outcome: CopyOutcome.Failed, error: 'Connection lost' })
    expect(freeze.isFrozen()).toBe(false)
  })

  it('reports an unknown outcome when the transaction times out, and keeps the freeze', async () => {
    sql.transactionAnswer = TransactionAnswer.TimeOut
    expect(await copyKvpToMysql(parts, CONSOLE)).toEqual({ outcome: CopyOutcome.Unknown })
    expect(freeze.isFrozen()).toBe(true)
  })
})

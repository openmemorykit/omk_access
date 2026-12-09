import { beforeEach, describe, expect, it } from 'vitest'
import { PENDING_ON_EMPTY_TABLES_ERROR, PENDING_UNREADABLE_ERROR, createMysqlAccessRepository, type MysqlAccessRepository } from '../../../../src/server/infrastructure/mysql-repository'
import { StartState } from '../../../../src/server/infrastructure/start-state'
import { RecordSql, SettingsSql } from '../../../../src/server/infrastructure/mysql/mysql-statements'
import { CREATE_TABLE_STATEMENTS, MYSQL_SCHEMA_VERSION } from '../../../../src/server/infrastructure/mysql/mysql-tables'
import { WriteKind } from '../../../../src/server/infrastructure/mysql/write-operation'
import { FakeLog, LICENSE_IDENTIFIER, LogLineKind, OTHER_LICENSE, START, recordOf } from '../../../support/fake-ports'
import { createFakeSqlClient, SqlMethod, type FakeSqlClient } from '../../../support/fake-sql-client'
import { createFakeTimer } from '../../../support/fake-timer'
import { createMemoryKvp, type MemoryKvp } from '../../../support/memory-kvp'

const ROW = { identifier: LICENSE_IDENTIFIER, label: 'Alex', allowed: true, priority: null, added_by: 'console', added_at: START }
const SETTINGS_ROW = { schema_version: MYSQL_SCHEMA_VERSION, whitelist_enabled: true, queue_enabled: false }

let sql: FakeSqlClient
let kvp: MemoryKvp
let log: FakeLog

beforeEach(() => {
  sql = createFakeSqlClient()
  sql.started = true
  kvp = createMemoryKvp()
  log = new FakeLog()
})

const open = (): Promise<MysqlAccessRepository> => createMysqlAccessRepository(sql, kvp, createFakeTimer(), log)
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('MySQL repository: a journal on empty tables, or unreadable (J7-D12)', () => {
  const REMOVAL = JSON.stringify({ kind: WriteKind.DeleteRecord, identifier: OTHER_LICENSE })
  const SAVE = JSON.stringify({ kind: WriteKind.SaveRecord, record: recordOf(LICENSE_IDENTIFIER) })
  const SETTINGS = JSON.stringify({ kind: WriteKind.SaveSettings, settings: { whitelistEnabled: true, queueEnabled: false } })

  it('refuses to load, replays nothing and writes one line, when the tables are empty and the journal holds two writes', async () => {
    kvp.values.set('pending:1', SAVE)
    kvp.values.set('pending:2', REMOVAL)
    const repository = await open()
    expect(repository.startState).toBe(StartState.PendingOnEmptyTables)
    expect(() => repository.load()).toThrow(PENDING_ON_EMPTY_TABLES_ERROR)
    expect(() => repository.saveRecord(recordOf(OTHER_LICENSE))).toThrow()
    expect(sql.sqlOf(SqlMethod.Execute)).toEqual(CREATE_TABLE_STATEMENTS.map((statement) => statement.sql))
    expect(sql.sqlOf(SqlMethod.Query)).toEqual([RecordSql.SelectAny, SettingsSql.Select])
    expect(log.lines).toEqual([{ kind: LogLineKind.StoragePendingOnEmptyTables, journal: { count: 2, settingsIncluded: false, kvpHoldsData: false } }])
    expect([...kvp.values.keys()].sort()).toEqual(['pending:1', 'pending:2'])
  })

  it('says whether the journal holds a settings write and whether the KVP holds data', async () => {
    kvp.values.set('pending:1', SETTINGS)
    kvp.values.set(`player:${LICENSE_IDENTIFIER}`, JSON.stringify({ label: '', allowed: true, priority: null, addedBy: 'console', addedAt: START }))
    await open()
    expect(log.lines).toEqual([{ kind: LogLineKind.StoragePendingOnEmptyTables, journal: { count: 1, settingsIncluded: true, kvpHoldsData: true } }])
  })

  it('replays the journal as before when only the settings row is there', async () => {
    sql.database.settings = SETTINGS_ROW
    kvp.values.set('pending:1', SAVE)
    const repository = await open()
    expect(repository.startState).toBe(StartState.Open)
    expect(repository.load().records).toEqual([recordOf(LICENSE_IDENTIFIER)])
  })

  it.each([
    ['full', true],
    ['empty', false],
  ])('refuses with its own state when one journal key is unreadable, on %s tables, and replays nothing', async (_case, full) => {
    if (full) sql.database.records.set(OTHER_LICENSE, { ...ROW, identifier: OTHER_LICENSE })
    kvp.values.set('pending:1', REMOVAL)
    kvp.values.set('pending:2', '{')
    const repository = await open()
    expect(repository.startState).toBe(StartState.PendingUnreadable)
    expect(() => repository.load()).toThrow(PENDING_UNREADABLE_ERROR)
    expect(log.lines).toEqual([{ kind: LogLineKind.StoragePendingUnreadable, unreadable: 1, readable: 1 }])
    expect(sql.sqlOf(SqlMethod.Execute)).toEqual(CREATE_TABLE_STATEMENTS.map((statement) => statement.sql))
    expect([...kvp.values.keys()].sort()).toEqual(['pending:1', 'pending:2'])
  })

  it('opens with the open state when the journal is empty', async () => {
    expect((await open()).startState).toBe(StartState.Open)
  })
})

describe('MySQL repository: a journal entry that cannot be removed (t10 M2)', () => {
  it('replays it at the head at the next start, never after a newer write', async () => {
    sql.database.records.set(LICENSE_IDENTIFIER, ROW)
    const stuckKey = 'pending:1'
    const firstKeyStuck = { ...kvp, delete: (key: string) => { if (key === stuckKey) throw new Error('DeleteResourceKvp failed'); kvp.delete(key) } }
    const repository = await createMysqlAccessRepository(sql, firstKeyStuck, createFakeTimer(), log)
    repository.saveRecord(recordOf(OTHER_LICENSE))
    repository.deleteRecord(OTHER_LICENSE)
    await settle()
    const restarted = await open()
    expect(restarted.load().records.map((record) => record.identifier)).toEqual([LICENSE_IDENTIFIER])
    expect([...kvp.values.keys()]).toEqual([])
  })
})

import { KVP_KEYS_MAX } from '@openmemorykit/core/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { COPY_NEEDED_ERROR, PENDING_ON_EMPTY_TABLES_ERROR, PENDING_UNREADABLE_ERROR, createMysqlAccessRepository, type MysqlAccessRepository } from '../../../../src/server/infrastructure/mysql-repository'
import { StartState } from '../../../../src/server/infrastructure/start-state'
import { RecordSql, SettingsSql, deleteRecordStatement, upsertRecordStatement, upsertSettingsStatement } from '../../../../src/server/infrastructure/mysql/mysql-statements'
import { CREATE_TABLE_STATEMENTS, MYSQL_SCHEMA_VERSION, MysqlTable } from '../../../../src/server/infrastructure/mysql/mysql-tables'
import { WriteKind } from '../../../../src/server/infrastructure/mysql/write-operation'
import { JOURNAL_FULL_ERROR, PENDING_WRITES_MAX } from '../../../../src/server/infrastructure/mysql/write-queue'
import { createAccessService } from '../../../../src/server/application/access-service'
import { EntryError } from '../../../../src/shared/access-events'
import { ADMIN, FakeLog, LICENSE_IDENTIFIER, LogLineKind, OTHER_LICENSE, START, fakePorts, recordOf } from '../../../support/fake-ports'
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

describe('MySQL repository: opening', () => {
  it('creates both tables if they are absent, before reading them', async () => {
    await open()
    expect(sql.calls.map((call) => call.method)).toEqual([SqlMethod.Execute, SqlMethod.Execute, SqlMethod.Query, SqlMethod.Query])
    expect(sql.sqlOf(SqlMethod.Execute)).toEqual(CREATE_TABLE_STATEMENTS.map((statement) => statement.sql))
    expect([...sql.database.tables]).toEqual([MysqlTable.Records, MysqlTable.Settings])
    expect(sql.sqlOf(SqlMethod.Query)).toEqual([RecordSql.SelectAll, SettingsSql.Select])
  })

  it('reads a valid row as a record, and the settings row', async () => {
    sql.database.records.set(LICENSE_IDENTIFIER, ROW)
    sql.database.settings = SETTINGS_ROW
    const repository = await open()
    expect(repository.load()).toEqual({ records: [recordOf(LICENSE_IDENTIFIER)], settings: { whitelistEnabled: true, queueEnabled: false } })
  })

  it.each([
    ['a label of 33 characters', { ...ROW, label: 'a'.repeat(33) }, null],
    ['an empty identifier', { ...ROW, identifier: '' }, null],
    ['allowed read as a number', { ...ROW, allowed: 1 }, null],
    ['schema_version at 2', ROW, { ...SETTINGS_ROW, schema_version: '2' }],
  ])('opens a repository whose load throws, with %s', async (_case, row, settings) => {
    sql.database.records.set(LICENSE_IDENTIFIER, row)
    sql.database.settings = settings
    const repository = await open()
    expect(() => repository.load()).toThrow(/omk_access_(records|settings)/)
    expect(() => repository.saveRecord(recordOf(LICENSE_IDENTIFIER))).toThrow()
    expect(repository.pendingWrites()).toBe(0)
  })

  it('rejects when a table cannot be created', async () => {
    sql.executeFailures.push('CREATE command denied')
    await expect(open()).rejects.toThrow('CREATE command denied')
  })

  it('rejects when a table cannot be read', async () => {
    sql.queryFailure = 'Connection lost'
    await expect(open()).rejects.toThrow('Connection lost')
  })

  it('rejects when oxmysql is not there', async () => {
    sql.started = false
    await expect(open()).rejects.toThrow()
  })
})

describe('MySQL repository: empty tables and the KVP (C1)', () => {
  it.each([
    ['a record', 'player:license:0000000000000000000000000000000000000001', JSON.stringify({ label: '', allowed: true, priority: null, addedBy: 'console', addedAt: START })],
    ['settings only', 'settings', JSON.stringify({ whitelistEnabled: true, queueEnabled: false })],
    ['an unreadable value', 'player:license:0000000000000000000000000000000000000001', '{'],
  ])('refuses to load and asks for the copy when the KVP holds %s', async (_case, key, value) => {
    kvp.values.set(key, value)
    const repository = await open()
    expect(() => repository.load()).toThrow(COPY_NEEDED_ERROR)
    expect(log.kinds()).toEqual([LogLineKind.StorageCopyNeeded])
  })

  it('loads an empty storage when the KVP is empty too', async () => {
    const repository = await open()
    expect(repository.load()).toEqual({ records: [], settings: null })
    expect(log.lines).toEqual([])
  })

  it('loads the tables without looking at the KVP once they hold data', async () => {
    sql.database.settings = SETTINGS_ROW
    kvp.values.set('settings', JSON.stringify({ whitelistEnabled: false, queueEnabled: true }))
    expect((await open()).load().settings).toEqual({ whitelistEnabled: true, queueEnabled: false })
  })
})

describe('MySQL repository: journal at startup', () => {
  it('replays two pending writes in their order, before reading the tables, and empties the journal', async () => {
    sql.database.records.set(OTHER_LICENSE, { ...ROW, identifier: OTHER_LICENSE })
    kvp.values.set('pending:2', JSON.stringify({ kind: WriteKind.DeleteRecord, identifier: OTHER_LICENSE }))
    kvp.values.set('pending:1', JSON.stringify({ kind: WriteKind.SaveRecord, record: recordOf(LICENSE_IDENTIFIER) }))
    const repository = await open()
    expect(sql.statements().slice(3, 5)).toEqual([upsertRecordStatement(recordOf(LICENSE_IDENTIFIER)), deleteRecordStatement(OTHER_LICENSE)])
    expect(sql.calls.slice(5).map((call) => call.method)).toEqual([SqlMethod.Query, SqlMethod.Query])
    expect(repository.load().records).toEqual([recordOf(LICENSE_IDENTIFIER)])
    expect([...kvp.values.keys()]).toEqual([])
  })

  it('rejects and keeps the journal when a replay fails', async () => {
    sql.database.records.set(LICENSE_IDENTIFIER, ROW)
    kvp.values.set('pending:1', JSON.stringify({ kind: WriteKind.DeleteRecord, identifier: OTHER_LICENSE }))
    const failing = { ...sql, execute: (statement: Parameters<typeof sql.execute>[0]) => (statement.sql === RecordSql.Delete ? Promise.reject(new Error('Lock wait timeout exceeded')) : sql.execute(statement)) }
    await expect(createMysqlAccessRepository(failing, kvp, createFakeTimer(), log)).rejects.toThrow('Lock wait timeout exceeded')
    expect([...kvp.values.keys()]).toEqual(['pending:1'])
  })

  it('opens a repository whose load throws when the journal is unreadable, and replays nothing', async () => {
    kvp.values.set('pending:1', '{')
    const repository = await open()
    expect(() => repository.load()).toThrow(PENDING_UNREADABLE_ERROR)
    expect(sql.sqlOf(SqlMethod.Execute)).toEqual(CREATE_TABLE_STATEMENTS.map((statement) => statement.sql))
  })
})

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

describe('MySQL repository: writes', () => {
  it('answers load from its cache, updated by each write, and counts the writes still waiting', async () => {
    sql.holdExecutes = true
    const opening = open()
    sql.held.splice(0).forEach((call) => { call.succeed() })
    await settle()
    sql.held.splice(0).forEach((call) => { call.succeed() })
    const repository = await opening
    repository.saveRecord(recordOf(LICENSE_IDENTIFIER))
    repository.saveRecord(recordOf(OTHER_LICENSE))
    repository.deleteRecord(LICENSE_IDENTIFIER)
    repository.saveSettings({ whitelistEnabled: true, queueEnabled: true })
    expect(repository.load()).toEqual({ records: [recordOf(OTHER_LICENSE)], settings: { whitelistEnabled: true, queueEnabled: true } })
    expect(repository.pendingWrites()).toBe(4)
    expect(sql.held.map((call) => call.statement)).toEqual([upsertRecordStatement(recordOf(LICENSE_IDENTIFIER))])
  })

  it('saves a record with INSERT … ON DUPLICATE KEY UPDATE', async () => {
    const repository = await open()
    repository.saveRecord(recordOf(LICENSE_IDENTIFIER))
    await settle()
    expect(sql.sqlOf(SqlMethod.Execute).at(-1)).toMatch(/^INSERT INTO `omk_access_records` .* ON DUPLICATE KEY UPDATE /)
    expect(sql.database.records.get(LICENSE_IDENTIFIER)).toEqual(ROW)
  })

  it('forms no query by concatenation: every call carries placeholders and a list of parameters', async () => {
    sql.database.settings = SETTINGS_ROW
    kvp.values.set('pending:1', JSON.stringify({ kind: WriteKind.DeleteRecord, identifier: OTHER_LICENSE }))
    const repository = await open()
    const hostile = recordOf(LICENSE_IDENTIFIER, { label: "x'); DROP TABLE y; --", addedBy: 'Bobby`' })
    repository.saveRecord(hostile)
    repository.deleteRecord(LICENSE_IDENTIFIER)
    repository.saveSettings({ whitelistEnabled: false, queueEnabled: true })
    await settle()
    expect(sql.statements().length).toBeGreaterThan(6)
    for (const statement of sql.statements()) {
      expect(Array.isArray(statement.parameters)).toBe(true)
      expect(statement.sql.split('?').length - 1).toBe(statement.parameters.length)
      expect(statement.sql).not.toContain('DROP TABLE y')
      expect(statement.sql).not.toContain('Bobby')
      expect(statement.sql).not.toContain(LICENSE_IDENTIFIER)
    }
    expect(sql.statements()).toContainEqual(upsertSettingsStatement({ whitelistEnabled: false, queueEnabled: true }))
  })
})

describe('MySQL repository: a full journal', () => {
  it('leaves half of a KVP key search to journal keys left behind, so the journal is always read whole', () => {
    expect(PENDING_WRITES_MAX * 2).toBe(KVP_KEYS_MAX)
  })

  const openWithHeldWrites = async (): Promise<MysqlAccessRepository> => {
    sql.holdExecutes = true
    const opening = open()
    sql.held.splice(0).forEach((call) => { call.succeed() })
    await settle()
    sql.held.splice(0).forEach((call) => { call.succeed() })
    return opening
  }
  const pendingKeys = (): string[] => [...kvp.values.keys()].filter((key) => key.startsWith('pending:'))

  it('refuses the write past the bound, writes no journal key for it, and takes one more once the head is confirmed', async () => {
    const repository = await openWithHeldWrites()
    for (let written = 0; written < PENDING_WRITES_MAX; written += 1) repository.saveRecord(recordOf(LICENSE_IDENTIFIER, { label: `n${written}` }))
    expect(pendingKeys()).toHaveLength(PENDING_WRITES_MAX)
    const cached = repository.load()
    expect(() => repository.saveRecord(recordOf(OTHER_LICENSE))).toThrow(JOURNAL_FULL_ERROR)
    expect(kvp.values.has(`pending:${PENDING_WRITES_MAX + 1}`)).toBe(false)
    expect(repository.pendingWrites()).toBe(PENDING_WRITES_MAX)
    expect(repository.load()).toEqual(cached)
    sql.held.splice(0).forEach((call) => { call.succeed() })
    await settle()
    expect(() => repository.saveRecord(recordOf(OTHER_LICENSE))).not.toThrow()
  })

  it('answers unavailable to addEntry and keeps the cache, when the journal is full', async () => {
    const repository = await openWithHeldWrites()
    for (let written = 0; written < PENDING_WRITES_MAX; written += 1) repository.saveSettings({ whitelistEnabled: true, queueEnabled: false })
    const ports = fakePorts()
    const service = createAccessService({ ...ports, repository })
    const before = repository.load()
    expect(service.addEntry(ADMIN, OTHER_LICENSE, '')).toEqual({ ok: false, error: EntryError.Unavailable })
    expect(repository.load()).toEqual(before)
    expect(ports.log.lines.map((line) => line.kind)).toEqual([LogLineKind.StorageFailure])
  })
})

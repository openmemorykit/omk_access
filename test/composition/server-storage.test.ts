import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import english from '../../locales/en.json'
import { COMPOSITION_FAILED_LINE } from '../../src/server/infrastructure/compose-server'
import { FROZEN_ERROR } from '../../src/server/infrastructure/storage-freeze'
import { WriteKind } from '../../src/server/infrastructure/mysql/write-operation'
import { RecordSql } from '../../src/server/infrastructure/mysql/mysql-statements'
import { MYSQL_SCHEMA_VERSION, MysqlTable } from '../../src/server/infrastructure/mysql/mysql-tables'
import { DATABASE_NEVER_STARTED, MYSQL_START_POLL_MS, MYSQL_START_WAIT_MS } from '../../src/server/infrastructure/open-repository'
import { UNAVAILABLE_FALLBACK } from '../../src/server/infrastructure/translate'
import { nextTurn, type FakeFivemDeferrals } from '../support/fake-fivem-connection'
import { LICENSE_IDENTIFIER, OTHER_LICENSE, START } from '../support/fake-ports'
import { SqlMethod, TransactionAnswer } from '../support/fake-sql-client'
import { createServerWorld, type ServerWorld } from '../support/server-world'

let world: ServerWorld

beforeEach(() => {
  world = createServerWorld()
  world.convars.set('omk_access_storage', 'mysql')
  world.sql.started = true
})

afterEach(() => world.restore())

const BYPASSING = 2
const ALLOWED_KINDS = 'kvp, mysql'
const STORED_RECORD = JSON.stringify({ label: 'Alex', allowed: true, priority: null, addedBy: 'console', addedAt: START })
const ROW = { identifier: LICENSE_IDENTIFIER, label: 'Alex', allowed: true, priority: null, added_by: 'console', added_at: START }

function doneOf(deferrals: FakeFivemDeferrals): readonly (string | undefined)[] | null {
  const done = deferrals.dones()[0]
  return done === undefined ? null : (done.args as readonly (string | undefined)[])
}

async function expectRefusedButBypassAdmitted(refusal: string): Promise<void> {
  expect(doneOf(await world.connect(1, [LICENSE_IDENTIFIER]))).toEqual([refusal])
  world.events.aces.set(BYPASSING, new Set(['omk_access.bypass']))
  expect(doneOf(await world.connect(BYPASSING, [OTHER_LICENSE]))).toEqual([])
}

function seedRecords(count: number): void {
  for (let index = 0; index < count; index += 1) {
    world.kvp.setString(`player:license:${index.toString(16).padStart(40, '0')}`, STORED_RECORD)
  }
}

describe('storage at composition: a KVP key list at its maximum (core M2)', () => {
  const KEYS_MAX = 10_000

  it('writes one line when the KVP search returns exactly its maximum of keys', async () => {
    world.convars.delete('omk_access_storage')
    seedRecords(KEYS_MAX)
    await world.compose()
    expect(world.printed).toEqual([english['storage.keysMaybeCut'].replace('{prefix}', 'player:').replace('{max}', String(KEYS_MAX))])
  })

  it('names the journal prefix when the KVP search for the pending writes returns its maximum', async () => {
    const pendingWrite = JSON.stringify({ kind: WriteKind.DeleteRecord, identifier: LICENSE_IDENTIFIER })
    for (let index = 1; index <= KEYS_MAX; index += 1) world.kvp.setString(`pending:${index}`, pendingWrite)
    await world.compose()
    expect(world.printed).toContain(english['storage.keysMaybeCut'].replace('{prefix}', 'pending:').replace('{max}', String(KEYS_MAX)))
  })

  it('writes nothing one key below the maximum', async () => {
    world.convars.delete('omk_access_storage')
    seedRecords(KEYS_MAX - 1)
    await world.compose()
    expect(world.printed).toEqual([])
  })
})

describe('storage at composition: choosing it', () => {
  it.each([['absent', null], ['kvp', 'kvp']])('uses the KVP when omk_access_storage is %s, without calling the database', async (_case, value) => {
    if (value === null) world.convars.delete('omk_access_storage')
    else world.convars.set('omk_access_storage', value)
    world.kvp.setString(`player:${LICENSE_IDENTIFIER}`, STORED_RECORD)
    await world.compose()
    expect(world.printed).toEqual([])
    world.console('whitelist on')
    expect(doneOf(await world.connect(1, [LICENSE_IDENTIFIER]))).toEqual([])
    expect(world.sql.calls).toEqual([])
  })

  it('refuses connections with one line giving the allowed values when omk_access_storage has an unknown value (J7-D13)', async () => {
    world.convars.set('omk_access_storage', 'mysqll')
    world.kvp.setString(`player:${LICENSE_IDENTIFIER}`, STORED_RECORD)
    await world.compose()
    expect(world.sql.calls).toEqual([])
    expect(world.printed[0]).toBe(english['storage.unknownKind'].replace('{value}', 'mysqll').replace('{allowed}', ALLOWED_KINDS))
    await expectRefusedButBypassAdmitted(english['refusal.unavailable'])
  })

  it('refuses the copy and shows the unknown value in the status, with the allowed values', async () => {
    world.convars.set('omk_access_storage', 'mysqll')
    world.kvp.setString(`player:${LICENSE_IDENTIFIER}`, STORED_RECORD)
    await world.compose()
    const refused = english['storage.unknownKindRefused'].replace('{allowed}', ALLOWED_KINDS)
    world.console('storage copy')
    await nextTurn()
    expect(world.consoleLines.at(-1)).toBe(refused)
    expect(world.sql.calls).toEqual([])
    expect(world.kvp.getString(`player:${LICENSE_IDENTIFIER}`)).toBe(STORED_RECORD)
    expect(world.console('status')).toContain(refused)
  })
})

describe('storage at composition: MySQL', () => {
  it('creates the tables if they are absent and admits normally once the repository is ready', async () => {
    await world.compose()
    expect([...world.sql.database.tables]).toEqual([MysqlTable.Records, MysqlTable.Settings])
    expect(world.printed).toEqual([])
    expect(doneOf(await world.connect(1, [LICENSE_IDENTIFIER]))).toEqual([])
  })

  it('refuses a connection as unavailable while oxmysql is not started, lets the bypass in, and composes once it starts within 30 s', async () => {
    world.sql.started = false
    await world.compose()
    expect(world.printed).toEqual([english['storage.waitingDatabase'].replace('{seconds}', '30')])
    await expectRefusedButBypassAdmitted(UNAVAILABLE_FALLBACK)
    world.timer.advance(MYSQL_START_WAIT_MS - MYSQL_START_POLL_MS)
    world.sql.started = true
    world.timer.advance(MYSQL_START_POLL_MS)
    await nextTurn()
    expect(doneOf(await world.connect(3, [LICENSE_IDENTIFIER]))).toEqual([])
  })

  it('writes the failure line and keeps refusing when oxmysql never starts', async () => {
    world.sql.started = false
    await world.compose()
    world.timer.advance(MYSQL_START_WAIT_MS)
    await nextTurn()
    expect(world.printed.at(-1)).toBe(`${COMPOSITION_FAILED_LINE}: Error: ${DATABASE_NEVER_STARTED}`)
    await expectRefusedButBypassAdmitted(UNAVAILABLE_FALLBACK)
  })

  it('writes the failure line and refuses when the tables cannot be created', async () => {
    world.sql.executeFailures.push('CREATE command denied')
    await world.compose()
    expect(world.printed).toEqual([`${COMPOSITION_FAILED_LINE}: Error: CREATE command denied`])
    await expectRefusedButBypassAdmitted(UNAVAILABLE_FALLBACK)
  })

  it('refuses connections but keeps the status command when a row is unreadable', async () => {
    world.sql.database.records.set(LICENSE_IDENTIFIER, { ...ROW, label: 'a'.repeat(33) })
    await world.compose()
    await expectRefusedButBypassAdmitted(english['refusal.unavailable'])
    expect(world.console('status')).toContain(english['console.status.storage'])
  })

  it('refuses connections when the settings row has another schema version', async () => {
    world.sql.database.settings = { schema_version: '2', whitelist_enabled: false, queue_enabled: false }
    await world.compose()
    await expectRefusedButBypassAdmitted(english['refusal.unavailable'])
  })

  it('refuses connections and asks for the copy when the tables are empty and the KVP is not', async () => {
    world.kvp.setString(`player:${LICENSE_IDENTIFIER}`, STORED_RECORD)
    await world.compose()
    expect(world.printed[0]).toBe(english['storage.copyNeeded'])
    await expectRefusedButBypassAdmitted(english['refusal.unavailable'])
  })

  it('refuses connections when the tables are empty and the KVP is unreadable', async () => {
    world.kvp.setString('settings', '{')
    await world.compose()
    expect(world.printed[0]).toBe(english['storage.copyNeeded'])
    await expectRefusedButBypassAdmitted(english['refusal.unavailable'])
  })

  it('admits normally when the tables and the KVP are both empty', async () => {
    await world.compose()
    expect(doneOf(await world.connect(1, [LICENSE_IDENTIFIER]))).toEqual([])
  })

  it('admits a whitelisted player from the rows of the tables', async () => {
    world.sql.database.records.set(LICENSE_IDENTIFIER, ROW)
    world.sql.database.settings = { schema_version: MYSQL_SCHEMA_VERSION, whitelist_enabled: true, queue_enabled: false }
    await world.compose()
    expect(doneOf(await world.connect(1, [LICENSE_IDENTIFIER]))).toEqual([])
    expect(doneOf(await world.connect(4, [OTHER_LICENSE]))?.[0]).toContain(OTHER_LICENSE)
  })
})

describe('storage at composition: writes', () => {
  it('shows the writes waiting in the status, and writes their number when the resource stops', async () => {
    await world.compose()
    world.sql.holdExecutes = true
    world.console(`whitelist add ${LICENSE_IDENTIFIER}`)
    world.console(`whitelist add ${OTHER_LICENSE}`)
    expect(world.console('status')).toContain(english['storage.status'].replace('{count}', '2'))
    world.events.emit('onResourceStop', 'another_resource')
    expect(world.printed.filter((line) => line.startsWith('Stopped with'))).toEqual([])
    world.events.emit('onResourceStop', 'omk_access')
    expect(world.printed).toContain(english['storage.pendingAtStop'].replace('{count}', '2'))
  })

  it('sends a console change to the database', async () => {
    await world.compose()
    world.console(`whitelist add ${LICENSE_IDENTIFIER} Alex`)
    await nextTurn()
    expect(world.sql.sqlOf(SqlMethod.Execute).at(-1)).toBe(RecordSql.Upsert)
    expect(world.sql.database.records.get(LICENSE_IDENTIFIER)).toMatchObject({ identifier: LICENSE_IDENTIFIER, label: 'Alex', allowed: true })
  })
})

describe('storage at composition: copy', () => {
  beforeEach(() => {
    world.convars.set('omk_access_storage', 'kvp')
    world.kvp.setString(`player:${LICENSE_IDENTIFIER}`, STORED_RECORD)
  })

  it('refuses any write after a successful copy, as unavailable, with one frozen line', async () => {
    await world.compose()
    world.console('storage copy')
    await nextTurn()
    expect(world.consoleLines.at(-1)).toContain('Copy done: 1 records')
    expect(world.console(`whitelist add ${OTHER_LICENSE}`)).toEqual([`Error: ${english['entry.error.unavailable']}`])
    expect(world.printed.filter((line) => line.includes('frozen'))).toEqual([`Storage failure: ${FROZEN_ERROR}`])
    expect(world.kvp.getString(`player:${OTHER_LICENSE}`)).toBeNull()
  })

  it('opens the writes again after a failed copy, and leaves the KVP intact', async () => {
    world.sql.transactionAnswer = TransactionAnswer.Refuse
    await world.compose()
    world.console('storage copy')
    await nextTurn()
    expect(world.consoleLines.at(-1)).toContain('Copy failed')
    expect(world.kvp.getString(`player:${LICENSE_IDENTIFIER}`)).toBe(STORED_RECORD)
    expect(world.console(`whitelist add ${OTHER_LICENSE}`)).toEqual([`Added: ${OTHER_LICENSE}`])
  })

  it('refuses the copy while a pending: write journal is left in the KVP, and leaves the writes open', async () => {
    world.kvp.setString('pending:1', JSON.stringify({ kind: 'deleteRecord', identifier: OTHER_LICENSE }))
    await world.compose()
    world.console('storage copy')
    await nextTurn()
    expect(world.consoleLines.at(-1)).toBe(english['storage.copyRefusedPending'])
    expect(world.sql.calls).toEqual([])
    expect(world.console(`whitelist add ${OTHER_LICENSE}`)).toEqual([`Added: ${OTHER_LICENSE}`])
  })

  it('refuses the copy when the storage is already mysql', async () => {
    world.convars.set('omk_access_storage', 'mysql')
    world.kvp.erase(`player:${LICENSE_IDENTIFIER}`)
    await world.compose()
    world.console('storage copy')
    await nextTurn()
    expect(world.consoleLines.at(-1)).toBe(english['storage.copyRefusedAlreadyMysql'])
  })
})

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import english from '../../locales/en.json'
import { WriteKind } from '../../src/server/infrastructure/mysql/write-operation'
import { CREATE_TABLE_STATEMENTS } from '../../src/server/infrastructure/mysql/mysql-tables'
import { nextTurn, type FakeFivemDeferrals } from '../support/fake-fivem-connection'
import { LICENSE_IDENTIFIER, OTHER_LICENSE, START, recordOf } from '../support/fake-ports'
import { SqlMethod } from '../support/fake-sql-client'
import { createServerWorld, type ServerWorld } from '../support/server-world'

let world: ServerWorld

beforeEach(() => {
  world = createServerWorld()
  world.convars.set('omk_access_storage', 'mysql')
  world.sql.started = true
})

afterEach(() => world.restore())

const BYPASSING = 2
const REMOVAL = JSON.stringify({ kind: WriteKind.DeleteRecord, identifier: OTHER_LICENSE })
const SAVE = JSON.stringify({ kind: WriteKind.SaveRecord, record: recordOf(LICENSE_IDENTIFIER) })
const STORED_RECORD = JSON.stringify({ label: 'Alex', allowed: true, priority: null, addedBy: 'console', addedAt: START })
const CREATE_SQL = CREATE_TABLE_STATEMENTS.map((statement) => statement.sql)

function doneOf(deferrals: FakeFivemDeferrals): readonly (string | undefined)[] | null {
  const done = deferrals.dones()[0]
  return done === undefined ? null : (done.args as readonly (string | undefined)[])
}

async function expectRefusedButBypassAdmitted(): Promise<void> {
  expect(doneOf(await world.connect(1, [LICENSE_IDENTIFIER]))).toEqual([english['refusal.unavailable']])
  world.events.aces.set(BYPASSING, new Set(['omk_access.bypass']))
  expect(doneOf(await world.connect(BYPASSING, [OTHER_LICENSE]))).toEqual([])
}

function pendingKeys(): readonly string[] {
  const { StartFindKvp, FindKvp, EndFindKvp } = world.kvp.natives
  const handle = StartFindKvp('pending:')
  const keys: string[] = []
  for (let key = FindKvp(handle); key !== null; key = FindKvp(handle)) keys.push(key)
  EndFindKvp(handle)
  return keys.sort()
}

describe('pending journal at startup', () => {
  it('refuses connections on empty tables with two journal writes, says both ways out and that the whitelist will start OFF, and writes nothing to the database', async () => {
    world.kvp.setString('pending:1', SAVE)
    world.kvp.setString('pending:2', REMOVAL)
    await world.compose()
    expect(world.printed[0]).toBe(english['storage.pendingOnEmptyTables'].replaceAll('{count}', '2'))
    expect(world.printed[1]).toBe(english['storage.pendingReplayWhitelistOff'])
    expect(world.printed[1]).toContain('whitelist will start OFF')
    expect(world.printed[1]).toContain('omk_access whitelist on')
    expect(world.printed[2]).toBe(english['storage.pendingDropEmptyStart'])
    expect(world.sql.sqlOf(SqlMethod.Execute)).toEqual(CREATE_SQL)
    expect(pendingKeys()).toEqual(['pending:1', 'pending:2'])
    await expectRefusedButBypassAdmitted()
  })

  it('says the replay keeps the journal settings, and that a drop leads to the copy when the KVP holds records', async () => {
    world.kvp.setString('pending:1', JSON.stringify({ kind: WriteKind.SaveSettings, settings: { whitelistEnabled: true, queueEnabled: false } }))
    world.kvp.setString(`player:${LICENSE_IDENTIFIER}`, STORED_RECORD)
    await world.compose()
    expect(world.printed.slice(0, 3)).toEqual([
      english['storage.pendingOnEmptyTables'].replaceAll('{count}', '1'),
      english['storage.pendingReplayWhitelistKept'],
      english['storage.pendingDropCopyNext'],
    ])
  })

  it('refuses connections with its own line when a journal key is unreadable', async () => {
    world.sql.database.records.set(LICENSE_IDENTIFIER, { identifier: LICENSE_IDENTIFIER, label: 'Alex', allowed: true, priority: null, added_by: 'console', added_at: START })
    world.kvp.setString('pending:1', REMOVAL)
    world.kvp.setString('pending:2', '{')
    await world.compose()
    expect(world.printed[0]).toBe(english['storage.pendingUnreadable'].replaceAll('{unreadable}', '1').replace('{readable}', '1'))
    expect(world.sql.sqlOf(SqlMethod.Execute)).toEqual(CREATE_SQL)
    await expectRefusedButBypassAdmitted()
  })
})

const STORED_ROW = { identifier: LICENSE_IDENTIFIER, label: 'Alex', allowed: true, priority: null, added_by: 'console', added_at: START }
const journalStatus = (count: number): string => english['storage.statusJournal'].replace('{count}', String(count))
const notOnEmptyTables = english['storage.pendingNotOnEmptyTables']

async function consoleSettled(line: string): Promise<readonly string[]> {
  world.console(line)
  await nextTurn()
  await nextTurn()
  return [...world.consoleLines]
}

describe('storage pending from the console', () => {
  it('lists the journal, replays it, and the status shows the journal count rather than 0', async () => {
    world.kvp.setString('pending:1', SAVE)
    world.kvp.setString('pending:2', REMOVAL)
    await world.compose()
    expect(world.console('status')).toContain(journalStatus(2))
    expect(world.console('storage pending')[0]).toBe(english['storage.pendingCount'].replace('{count}', '2'))
    expect(await consoleSettled('storage pending replay 2')).toContain(english['storage.pendingReplayed'].replace('{count}', '2'))
    expect(pendingKeys()).toEqual([])
    expect(world.console('status')).toContain(journalStatus(0))
  })

  it('says the command failed when the journal cannot be read', async () => {
    world.kvp.setString('pending:1', SAVE)
    await world.compose()
    world.kvp.failFind(true)
    expect((await consoleSettled('storage pending drop 1')).at(-1)).toContain(english['storage.pendingFailed'].split('{error}')[0])
  })

  it('reads the journal with an unknown storage kind, and refuses drop and replay', async () => {
    world.convars.set('omk_access_storage', 'mysqll')
    world.kvp.setString('pending:1', REMOVAL)
    await world.compose()
    expect(world.console('storage pending')).toHaveLength(3)
    expect(await consoleSettled('storage pending drop 1')).toEqual([notOnEmptyTables])
    expect(world.console('status')).toContain(journalStatus(1))
    expect(world.sql.calls).toEqual([])
    expect(pendingKeys()).toEqual(['pending:1'])
  })

  it('refuses drop and replay with the kvp storage', async () => {
    world.convars.set('omk_access_storage', 'kvp')
    world.kvp.setString('pending:1', REMOVAL)
    await world.compose()
    expect(await consoleSettled('storage pending drop 1')).toEqual([notOnEmptyTables])
    expect(await consoleSettled('storage pending replay 1')).toEqual([notOnEmptyTables])
    expect(pendingKeys()).toEqual(['pending:1'])
  })

  it('refuses drop and replay while the storage lives with the database down and a removal waiting', async () => {
    world.sql.database.records.set(LICENSE_IDENTIFIER, STORED_ROW)
    await world.compose()
    world.sql.started = false
    world.console(`whitelist remove ${LICENSE_IDENTIFIER}`)
    expect(pendingKeys()).toEqual(['pending:1'])
    expect(await consoleSettled('storage pending drop 1')).toEqual([notOnEmptyTables])
    expect(await consoleSettled('storage pending replay 1')).toEqual([notOnEmptyTables])
    expect(pendingKeys()).toEqual(['pending:1'])
  })

  it('refuses drop and replay when the tables were emptied while the storage lives: the state is fixed at startup', async () => {
    world.sql.database.records.set(LICENSE_IDENTIFIER, STORED_ROW)
    await world.compose()
    world.sql.holdExecutes = true
    world.console(`whitelist remove ${LICENSE_IDENTIFIER}`)
    world.sql.database.records.clear()
    expect(await consoleSettled('storage pending drop 1')).toEqual([notOnEmptyTables])
    expect(await consoleSettled('storage pending replay 1')).toEqual([notOnEmptyTables])
    expect(pendingKeys()).toEqual(['pending:1'])
  })
})

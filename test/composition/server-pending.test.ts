import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import english from '../../locales/en.json'
import { WriteKind } from '../../src/server/infrastructure/mysql/write-operation'
import { CREATE_TABLE_STATEMENTS } from '../../src/server/infrastructure/mysql/mysql-tables'
import { type FakeFivemDeferrals } from '../support/fake-fivem-connection'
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

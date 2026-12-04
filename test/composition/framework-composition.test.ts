import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import english from '../../locales/en.json'
import { COMPOSITION_FAILED_LINE } from '../../src/server/infrastructure/compose-server'
import { Convar } from '../../src/server/infrastructure/config'
import { FRAMEWORK_LOOKUP_TIMEOUT_MS } from '../../src/server/infrastructure/esx-bridge'
import { FrameworkConvar } from '../../src/server/infrastructure/framework-config'
import { MYSQL_START_WAIT_MS } from '../../src/server/infrastructure/open-repository'
import { UNAVAILABLE_FALLBACK } from '../../src/server/infrastructure/translate'
import { Outcome, RequestKind } from '../../src/shared'
import { createGroupDatabase, installEsxExports, NEVER, type FakeEsx, type FakeGroupDatabase } from '../support/fake-esx'
import { nextTurn, type FakeFivemDeferrals } from '../support/fake-fivem-connection'
import { createServerWorld, type ServerWorld } from '../support/server-world'

const GROUP_SOURCE = 9
const SEATED = `license:${'11aa'.repeat(10)}`
const PLAIN = `license:${'22bb'.repeat(10)}`
const GROUPED_LICENCE = '33cc'.repeat(10)
const GROUPED = `license:${GROUPED_LICENCE}`
const NOT_FORBIDDEN = { outcome: Outcome.Done }
const FORBIDDEN = { outcome: Outcome.Forbidden }

let world: ServerWorld
let esx: FakeEsx
let database: FakeGroupDatabase

beforeEach(() => {
  world = createServerWorld()
  esx = installEsxExports()
  database = createGroupDatabase()
  world.sql.query = (statement) => database.query(statement)
})

afterEach(() => world.restore())

function useEsx(settings: Readonly<Record<string, string>> = {}): void {
  world.convars.set(FrameworkConvar.Framework, 'esx')
  Object.entries(settings).forEach(([name, value]) => world.convars.set(name, value))
}

function listPage(source: number): unknown {
  return world.ask(source, { kind: RequestKind.ListPage, page: 1 })
}

function lastUpdate(deferrals: FakeFivemDeferrals): unknown {
  return deferrals.updates().at(-1)?.args[0]
}

const FRAMEWORK_TEXT_STARTS = Object.entries(english).filter(([key]) => key.startsWith('framework.')).map(([, text]) => text.slice(0, text.indexOf('{')))

function frameworkLines(): string[] {
  return world.printed.filter((line) => FRAMEWORK_TEXT_STARTS.some((start) => line.startsWith(start)))
}

function positionLine(level: string): string {
  return `Priority: ${level}.`
}

function showTheQueueTextWhereTheLevelIsRead(): void {
  world.convars.set(Convar.QueueCard, 'off')
}

async function startQueueWithOneSeat(): Promise<void> {
  world.convars.set('omk_access_priorities', 'staff:100 vip:50')
  world.convars.set('omk_access_queue_slots', '1')
  showTheQueueTextWhereTheLevelIsRead()
  await world.compose()
  world.console('queue on')
  await world.connect(1, [SEATED])
  world.join(1, 1001)
  database.statements.length = 0
}

describe('framework none (default)', () => {
  it('keeps the rights of milestone 5: a group gives nothing and nobody asks ESX or the database', async () => {
    world.convars.set(FrameworkConvar.GroupLevels, 'vip:vip')
    await startQueueWithOneSeat()
    esx.groups.set(GROUP_SOURCE, 'admin')
    expect(listPage(GROUP_SOURCE)).toMatchObject(FORBIDDEN)
    await world.connect(2, [GROUPED])
    expect(esx.calls).toEqual([])
    expect(database.statements).toEqual([])
    expect(frameworkLines()).toEqual([])
  })
})

describe('ESX bridge before the composition is done', () => {
  it('refuses as unavailable, lets the bypass in, and asks neither ESX nor the database for a group', async () => {
    useEsx({ [FrameworkConvar.GroupLevels]: 'vip:vip', omk_access_storage: 'mysql' })
    world.sql.started = false
    await world.compose()
    esx.groups.set(1, 'admin')
    const refused = await world.connect(1, [GROUPED])
    world.events.aces.set(2, new Set(['omk_access.bypass']))
    const bypassing = await world.connect(2, [PLAIN])
    expect(refused.dones().map((done) => done.args)).toEqual([[UNAVAILABLE_FALLBACK]])
    expect(bypassing.dones().map((done) => done.args)).toEqual([[]])
    expect(esx.calls).toEqual([])
    expect(database.statements).toEqual([])
  })
})

describe('ESX bridge when the composition is rejected', () => {
  it('refuses as unavailable, lets the bypass in, asks neither ESX nor the database, and writes one line', async () => {
    useEsx({ [FrameworkConvar.GroupLevels]: 'vip:vip', omk_access_storage: 'mysql' })
    world.sql.started = false
    await world.compose()
    world.timer.advance(MYSQL_START_WAIT_MS)
    await nextTurn()
    esx.groups.set(1, 'admin')
    const refused = await world.connect(1, [GROUPED])
    world.events.aces.set(2, new Set(['omk_access.bypass']))
    const bypassing = await world.connect(2, [PLAIN])
    expect(refused.dones().map((done) => done.args)).toEqual([[UNAVAILABLE_FALLBACK]])
    expect(bypassing.dones().map((done) => done.args)).toEqual([[]])
    expect(esx.calls).toEqual([])
    expect(database.statements).toEqual([])
    expect(world.printed.filter((line) => line.startsWith(COMPOSITION_FAILED_LINE))).toHaveLength(1)
  })
})

describe('ESX bridge: rights in game', () => {
  it('lets a player of the admin group administer without the ACE, reading the group again at every request', async () => {
    useEsx()
    await world.compose()
    esx.groups.set(GROUP_SOURCE, 'admin')
    expect(listPage(GROUP_SOURCE)).toMatchObject(NOT_FORBIDDEN)
    esx.groups.set(GROUP_SOURCE, 'user')
    expect(listPage(GROUP_SOURCE)).toMatchObject(FORBIDDEN)
  })

  it('refuses a player of the user group, and any player when the ESX export throws', async () => {
    useEsx()
    await world.compose()
    esx.groups.set(GROUP_SOURCE, 'user')
    expect(listPage(GROUP_SOURCE)).toMatchObject(FORBIDDEN)
    esx.groups.set(GROUP_SOURCE, 'admin')
    esx.failure = new Error('No such export RunStaticPlayerMethod in resource es_extended')
    expect(listPage(GROUP_SOURCE)).toMatchObject(FORBIDDEN)
  })

  it('refuses the admin group with one line when es_extended is missing (t9 Minor 3)', async () => {
    useEsx()
    await world.compose()
    vi.stubGlobal('exports', {})
    expect(listPage(GROUP_SOURCE)).toMatchObject(FORBIDDEN)
    expect(listPage(GROUP_SOURCE)).toMatchObject(FORBIDDEN)
    expect(frameworkLines()).toHaveLength(1)
    expect(frameworkLines()[0]).toMatch(/^Could not ask es_extended for the group of a player in game: .+\. Rights through a group are refused until it answers\.$/)
  })

  it('never lets a group bypass the whitelist', async () => {
    useEsx()
    await world.compose()
    world.console('whitelist on')
    esx.groups.set(2, 'admin')
    const refused = await world.connect(2, [GROUPED])
    expect(refused.dones()[0]?.args).toEqual([english['refusal.whitelist'].replace('{identifier}', GROUPED)])
  })

  it('ignores an invalid name of omk_access_admin_groups with one line', async () => {
    useEsx({ [FrameworkConvar.AdminGroups]: 'Bad-Name owner' })
    await world.compose()
    esx.groups.set(GROUP_SOURCE, 'owner')
    expect(listPage(GROUP_SOURCE)).toMatchObject(NOT_FORBIDDEN)
    expect(listPage(GROUP_SOURCE)).toMatchObject(NOT_FORBIDDEN)
    esx.groups.set(GROUP_SOURCE, 'admin')
    expect(listPage(GROUP_SOURCE)).toMatchObject(FORBIDDEN)
    expect(frameworkLines()).toEqual(['The convar omk_access_admin_groups holds an invalid group, ignored: Bad-Name'])
  })
})

describe('ESX bridge: queue level of a connecting player', () => {
  it('places a player of the vip group with the weight of vip, ahead of a player without a group', async () => {
    useEsx({ [FrameworkConvar.GroupLevels]: 'vip:vip' })
    await startQueueWithOneSeat()
    const plain = await world.connect(2, [PLAIN])
    database.answer = [{ group: 'vip' }]
    const grouped = await world.connect(3, [GROUPED])
    expect(lastUpdate(grouped)).toContain(positionLine('vip'))
    expect(lastUpdate(grouped)).toContain('you are 1st of 2')
    expect(database.statements.at(-1)).toEqual({ sql: 'SELECT `group` FROM `users` WHERE `identifier` = ?', parameters: [GROUPED_LICENCE] })
    world.leave(1001)
    world.tick()
    expect(grouped.dones()).toHaveLength(1)
    expect(plain.dones()).toEqual([])
  })

  it('keeps the level of the group for a player who waits longer than 15 minutes', async () => {
    useEsx({ [FrameworkConvar.GroupLevels]: 'vip:vip' })
    await startQueueWithOneSeat()
    const plain = await world.connect(2, [PLAIN])
    database.answer = [{ group: 'vip' }]
    const grouped = await world.connect(3, [GROUPED])
    for (let minutes = 0; minutes < 20; minutes += 5) {
      world.clock.advance(5 * 60 * 1000)
      world.tick()
    }
    expect(lastUpdate(grouped)).toContain(positionLine('vip'))
    world.leave(1001)
    world.tick()
    expect(grouped.dones()).toHaveLength(1)
    expect(plain.dones()).toEqual([])
  })

  it('keeps the stronger level of the record over the level of the group', async () => {
    useEsx({ [FrameworkConvar.GroupLevels]: 'vip:vip' })
    await startQueueWithOneSeat()
    world.console(`priority ${GROUPED} staff`)
    database.answer = [{ group: 'vip' }]
    expect(lastUpdate(await world.connect(2, [GROUPED]))).toContain(positionLine('staff'))
  })

  it('reads every character slot in one query and keeps the strongest group', async () => {
    useEsx({ [FrameworkConvar.GroupLevels]: 'vip:vip mod:staff', [FrameworkConvar.EsxIdentifier]: 'char' })
    await startQueueWithOneSeat()
    database.answer = [{ group: 'vip' }, { group: 'user' }, { group: 'mod' }]
    expect(lastUpdate(await world.connect(2, [GROUPED]))).toContain(positionLine('staff'))
    expect(database.statements).toEqual([{
      sql: 'SELECT `group` FROM `users` WHERE `identifier` IN (?, ?, ?, ?)',
      parameters: [1, 2, 3, 4].map((slot) => `char${slot}:${GROUPED_LICENCE}`),
    }])
  })

  it('gives no level when the row is missing', async () => {
    useEsx({ [FrameworkConvar.GroupLevels]: 'vip:vip' })
    await startQueueWithOneSeat()
    expect(lastUpdate(await world.connect(2, [GROUPED]))).toContain(positionLine(english['queue.level.none']))
  })

  it('places the player without a level, with one line, when the database takes longer than 2 s', async () => {
    useEsx({ [FrameworkConvar.GroupLevels]: 'vip:vip' })
    await startQueueWithOneSeat()
    database.answer = NEVER
    const slow = await world.connect(2, [GROUPED])
    expect(slow.updates()).toHaveLength(1)
    world.timer.advance(FRAMEWORK_LOOKUP_TIMEOUT_MS)
    await nextTurn()
    expect(lastUpdate(slow)).toContain(positionLine(english['queue.level.none']))
    expect(frameworkLines()).toEqual([`Could not read the framework group of a connecting player: no answer from the database within ${FRAMEWORK_LOOKUP_TIMEOUT_MS} ms. The player gets no group level.`])
  })

  it('asks no group for a player refused by the whitelist', async () => {
    useEsx({ [FrameworkConvar.GroupLevels]: 'vip:vip' })
    await startQueueWithOneSeat()
    world.console('whitelist on')
    await world.connect(2, [GROUPED])
    expect(database.statements).toEqual([])
  })

  it('asks no group while the queue is off', async () => {
    useEsx({ [FrameworkConvar.GroupLevels]: 'vip:vip' })
    await world.compose()
    await world.connect(2, [GROUPED])
    expect(database.statements).toEqual([])
  })

  it('asks no group without omk_access_group_levels, nor when its only level is unknown, with one line', async () => {
    useEsx()
    await startQueueWithOneSeat()
    await world.connect(2, [GROUPED])
    world.convars.set(FrameworkConvar.GroupLevels, 'vip:gold')
    await world.connect(3, [PLAIN])
    expect(database.statements).toEqual([])
    expect(frameworkLines()).toEqual(['The pair vip:gold of omk_access_group_levels names a level missing from omk_access_priorities, ignored.'])
  })
})

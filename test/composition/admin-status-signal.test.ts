import { ALL_PLAYERS } from '@openmemorykit/core/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import english from '../../locales/en.json'
import { COMPOSITION_FAILED_LINE } from '../../src/server/infrastructure/compose-server'
import { MISSING_LISTENER } from '../../src/server/infrastructure/convar-changes'
import { FrameworkConvar } from '../../src/server/infrastructure/framework-config'
import { AccessEvent, Outcome, RequestKind } from '../../src/shared'
import { createGroupDatabase, installEsxExports, type FakeEsx } from '../support/fake-esx'
import type { FakeFivemDeferrals } from '../support/fake-fivem-connection'
import { createServerWorld, type ServerWorld } from '../support/server-world'

const PLAYER = 7
const OTHER_PLAYER = 8
const ABSENT_PLAYER = 77
const PLAYER_LICENSE = `license:${'44dd'.repeat(10)}`
const OTHER_LICENSE = `license:${'55ee'.repeat(10)}`
const ESX_PLAYER_LOADED = 'esx:playerLoaded'
const ESX_SET_GROUP = 'esx:setGroup'
const ONE_SECOND_MS = 1000
const FRAMEWORK_MODES = ['none', 'esx'] as const
const WITHIN_A_SECOND_MS = 300
const NO_GROUP_ADMINISTERS = 'none'
const LEVEL_PAIR = 'vip:vip'
const ADMIN_GROUP = 'admin'
const UNRELATED_VALUE = 'x'

let world: ServerWorld
let esx: FakeEsx

beforeEach(() => {
  world = createServerWorld()
  esx = installEsxExports()
  const database = createGroupDatabase()
  world.sql.query = (statement) => database.query(statement)
})

afterEach(() => world.restore())

function signalTargets(): number[] {
  return world.sentToClients.filter((sent) => sent.name === AccessEvent.AdminStatusStale).map((sent) => sent.target)
}

function signalTargetsAfterStart(): number[] {
  return signalTargets().filter((target) => target !== ALL_PLAYERS)
}

function elapse(milliseconds: number): void {
  world.clock.advance(milliseconds)
  world.timer.advance(milliseconds)
}

async function seat(temporarySource: number, source: number, identifier: string): Promise<void> {
  await world.connect(temporarySource, [identifier])
  world.join(temporarySource, source)
}

async function composeWithSeatedPlayers(framework: string): Promise<void> {
  world.convars.set(FrameworkConvar.Framework, framework)
  await world.compose()
  await seat(1, PLAYER, PLAYER_LICENSE)
  await seat(2, OTHER_PLAYER, OTHER_LICENSE)
}

describe('the admin status signal once the composition is done (D2)', () => {
  it('signals every player once, with no payload, when the request channel already listens', async () => {
    await world.compose()
    const signals = world.sentToClients.filter((sent) => sent.name === AccessEvent.AdminStatusStale)
    expect(signals).toEqual([{ target: ALL_PLAYERS, name: AccessEvent.AdminStatusStale, payload: null, requestChannelListening: true }])
  })

  it('signals nobody when building a native adapter throws', async () => {
    world.failAdapters = true
    await world.compose()
    expect(signalTargets()).toEqual([])
  })

  it('signals nobody when the composition throws before the request channel', async () => {
    world.failCommandRegistration = true
    await world.compose()
    expect(signalTargets()).toEqual([])
  })

  it('signals nobody when the repository cannot be opened', async () => {
    world.convars.set('omk_access_storage', 'mysql')
    world.sql.started = true
    world.sql.executeFailures.push('CREATE command denied')
    await world.compose()
    expect(world.printed).toEqual([`${COMPOSITION_FAILED_LINE}: Error: CREATE command denied`])
    expect(signalTargets()).toEqual([])
  })
})

describe('the admin status signal and the composed services (D2 N2)', () => {
  it('signals nobody when registering the request channel throws after the services are built', async () => {
    world.failListening = true
    await world.compose()
    expect(world.printed).toHaveLength(1)
    expect(signalTargets()).toEqual([])
  })

  it('keeps the services composed, admits a connection, and writes its own line, not the composition failure, when sending the signal throws', async () => {
    world.onSentToClient = () => { throw new Error('emitToClient is unavailable') }
    await world.compose()
    expect(world.printed).toEqual([english['log.adminStatusSignalFailed'].replace('{error}', 'emitToClient is unavailable')])
    const deferrals = await world.connect(1, [PLAYER_LICENSE])
    expect(deferrals.dones().map((done) => done.args)).toEqual([[]])
  })

  it('has the services composed when the signal goes out: a stop of the resource sent at that moment reaches the queue', async () => {
    world.onSentToClient = () => { world.events.emit('onResourceStop', 'omk_access') }
    await world.compose()
    expect(world.printed).toEqual([english['log.queue.restarted'].replace('{count}', '0')])
  })

  it('signals every player once after a successful composition, and a connection started then is admitted', async () => {
    const connecting: Promise<FakeFivemDeferrals>[] = []
    world.onSentToClient = () => { connecting.push(world.connect(1, [PLAYER_LICENSE])) }
    await world.compose()
    const [deferrals] = await Promise.all(connecting)
    expect(signalTargets()).toEqual([ALL_PLAYERS])
    expect(deferrals?.dones().map((done) => done.args)).toEqual([[]])
  })
})

describe('the admin status signal on the ESX events (D1)', () => {
  it.each(FRAMEWORK_MODES.flatMap((framework) => [ESX_PLAYER_LOADED, ESX_SET_GROUP].map((event) => [event, framework] as const)))(
    'signals the player on %s, in the %s mode',
    async (event, framework) => {
      await composeWithSeatedPlayers(framework)
      world.events.emit(event, PLAYER, {}, false)
      expect(signalTargetsAfterStart()).toEqual([PLAYER])
    },
  )

  it.each([
    ['a text id', String(PLAYER)],
    ['a decimal id', PLAYER + 0.5],
    ['a negative id', -PLAYER],
    ['the console id', 0],
    ['no id', undefined],
    ['a player who is not connected', ABSENT_PLAYER],
  ])('ignores %s, without a line', async (_name, id) => {
    await composeWithSeatedPlayers('esx')
    const printedBefore = [...world.printed]
    world.events.emit(ESX_PLAYER_LOADED, id, {}, false)
    world.events.emit(ESX_SET_GROUP, id, 'admin', 'user')
    expect(signalTargetsAfterStart()).toEqual([])
    expect(world.printed).toEqual(printedBefore)
  })

  it('signals the same player once per second at most, and each player apart', async () => {
    await composeWithSeatedPlayers('none')
    world.events.emit(ESX_PLAYER_LOADED, PLAYER, {}, false)
    world.events.emit(ESX_SET_GROUP, PLAYER, 'admin', 'user')
    world.events.emit(ESX_SET_GROUP, OTHER_PLAYER, 'admin', 'user')
    world.clock.advance(ONE_SECOND_MS - 1)
    world.events.emit(ESX_SET_GROUP, PLAYER, 'user', 'admin')
    world.clock.advance(1)
    world.events.emit(ESX_SET_GROUP, PLAYER, 'admin', 'user')
    expect(signalTargetsAfterStart()).toEqual([PLAYER, OTHER_PLAYER, PLAYER])
  })

  it('sends a group change held in the window once, at the end of the window, never a third time (D1 M1)', async () => {
    await composeWithSeatedPlayers('esx')
    world.events.emit(ESX_SET_GROUP, PLAYER, 'admin', 'user')
    elapse(WITHIN_A_SECOND_MS)
    world.events.emit(ESX_SET_GROUP, PLAYER, 'user', 'admin')
    elapse(WITHIN_A_SECOND_MS)
    world.events.emit(ESX_SET_GROUP, PLAYER, 'admin', 'user')
    expect(signalTargetsAfterStart()).toEqual([PLAYER])
    elapse(ONE_SECOND_MS - 601)
    expect(signalTargetsAfterStart()).toEqual([PLAYER])
    elapse(1)
    expect(signalTargetsAfterStart()).toEqual([PLAYER, PLAYER])
    elapse(5 * ONE_SECOND_MS)
    expect(signalTargetsAfterStart()).toEqual([PLAYER, PLAYER])
  })

  it('arms no deferred send when no event was held', async () => {
    await composeWithSeatedPlayers('esx')
    const pendingBefore = world.timer.pending()
    world.events.emit(ESX_SET_GROUP, PLAYER, 'admin', 'user')
    expect(world.timer.pending()).toBe(pendingBefore)
    elapse(5 * ONE_SECOND_MS)
    expect(signalTargetsAfterStart()).toEqual([PLAYER])
  })

  it('cancels the deferred send of a player who leaves during the window', async () => {
    await composeWithSeatedPlayers('esx')
    world.events.emit(ESX_SET_GROUP, PLAYER, 'admin', 'user')
    elapse(WITHIN_A_SECOND_MS)
    world.events.emit(ESX_SET_GROUP, PLAYER, 'user', 'admin')
    world.leave(PLAYER)
    elapse(5 * ONE_SECOND_MS)
    expect(signalTargetsAfterStart()).toEqual([PLAYER])
  })

  it('forgets a player who left: a new player under the same id is signalled at once', async () => {
    await composeWithSeatedPlayers('none')
    world.events.emit(ESX_PLAYER_LOADED, PLAYER, {}, false)
    world.leave(PLAYER)
    await seat(3, PLAYER, OTHER_LICENSE)
    world.events.emit(ESX_PLAYER_LOADED, PLAYER, {}, false)
    expect(signalTargetsAfterStart()).toEqual([PLAYER, PLAYER])
  })

  it('lets a player whose character was just loaded get his new status from the request channel', async () => {
    await composeWithSeatedPlayers('esx')
    expect(world.ask(PLAYER, { kind: RequestKind.AdminStatus })).toMatchObject({ outcome: Outcome.Done, data: { admin: false } })
    esx.groups.set(PLAYER, 'admin')
    world.events.emit(ESX_PLAYER_LOADED, PLAYER, {}, false)
    expect(signalTargetsAfterStart()).toEqual([PLAYER])
    expect(world.ask(PLAYER, { kind: RequestKind.AdminStatus })).toMatchObject({ outcome: Outcome.Done, data: { admin: true } })
  })
})

describe('the admin status signal on a change of the right-giving convars', () => {
  const WATCHED_CONVARS = [FrameworkConvar.AdminGroups]
  const CONVARS_GIVING_NO_RIGHT = [FrameworkConvar.GroupLevels, FrameworkConvar.Framework]
  const UNRELATED_CONVAR = 'sv_hostname'

  function broadcastsAfterStart(): number[] {
    return signalTargets().slice(1)
  }

  it.each(WATCHED_CONVARS)('signals every player once, at the end of the window, when %s changes', async (convar) => {
    await world.compose()
    world.changeConvar(convar, NO_GROUP_ADMINISTERS)
    expect(broadcastsAfterStart()).toEqual([])
    elapse(ONE_SECOND_MS)
    expect(broadcastsAfterStart()).toEqual([ALL_PLAYERS])
  })

  it.each(CONVARS_GIVING_NO_RIGHT)('signals nothing when %s changes', async (convar) => {
    await world.compose()
    world.changeConvar(convar, NO_GROUP_ADMINISTERS)
    elapse(5 * ONE_SECOND_MS)
    expect(broadcastsAfterStart()).toEqual([])
  })

  it('hands the native the watched convar names', async () => {
    await world.compose()
    expect(world.watchedConvars).toEqual([FrameworkConvar.AdminGroups])
  })

  it('signals once when several changes come within the second', async () => {
    await world.compose()
    world.changeConvar(FrameworkConvar.AdminGroups, NO_GROUP_ADMINISTERS)
    elapse(WITHIN_A_SECOND_MS)
    world.changeConvar(FrameworkConvar.GroupLevels, LEVEL_PAIR)
    elapse(WITHIN_A_SECOND_MS)
    world.changeConvar(FrameworkConvar.AdminGroups, ADMIN_GROUP)
    elapse(5 * ONE_SECOND_MS)
    expect(broadcastsAfterStart()).toEqual([ALL_PLAYERS])
  })

  it('signals again for a change that comes after the window', async () => {
    await world.compose()
    world.changeConvar(FrameworkConvar.AdminGroups, NO_GROUP_ADMINISTERS)
    elapse(ONE_SECOND_MS)
    world.changeConvar(FrameworkConvar.AdminGroups, ADMIN_GROUP)
    elapse(ONE_SECOND_MS)
    expect(broadcastsAfterStart()).toEqual([ALL_PLAYERS, ALL_PLAYERS])
  })

  it('signals nothing for an unrelated convar', async () => {
    await world.compose()
    world.changeConvar(UNRELATED_CONVAR, UNRELATED_VALUE)
    elapse(5 * ONE_SECOND_MS)
    expect(broadcastsAfterStart()).toEqual([])
  })

  it('keeps the composition and writes one line when the runtime has no convar listener', async () => {
    world.convarWatchUnavailable = true
    await world.compose()
    expect(world.printed).toEqual([english['log.convarWatchUnavailable'].replace('{error}', MISSING_LISTENER)])
    expect(signalTargets()).toEqual([ALL_PLAYERS])
    const deferrals = await world.connect(1, [PLAYER_LICENSE])
    expect(deferrals.dones().map((done) => done.args)).toEqual([[]])
  })
})

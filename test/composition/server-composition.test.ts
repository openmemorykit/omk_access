import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import english from '../../locales/en.json'
import { COMPOSITION_FAILED_LINE } from '../../src/server/infrastructure/compose-server'
import { UNREADABLE_ERROR } from '../../src/server/infrastructure/error-text'
import { UNAVAILABLE_FALLBACK } from '../../src/server/infrastructure/translate'
import { FivemCallKind, type FakeFivemDeferrals } from '../support/fake-fivem-connection'
import { LICENSE_IDENTIFIER, OTHER_LICENSE } from '../support/fake-ports'
import { createServerWorld, type ServerWorld } from '../support/server-world'
import { Outcome, RequestKind, type AccessResponse } from '../../src/shared'

let world: ServerWorld

beforeEach(() => {
  world = createServerWorld()
})

afterEach(() => world.restore())

const ADMIN_SOURCE = 9
const SEATED = `license:${'11aa'.repeat(10)}`

const whitelistRefusalOf = (identifier: string): string => english['refusal.whitelist'].replace('{identifier}', identifier)

function doneOf(deferrals: FakeFivemDeferrals): readonly (string | undefined)[] | null {
  const done = deferrals.dones()[0]
  return done === undefined ? null : (done.args as readonly (string | undefined)[])
}

async function startQueue(slots: number): Promise<void> {
  world.convars.set('omk_access_queue_slots', String(slots))
  await world.compose()
  world.console('queue on')
}

async function seat(source: number, identifier: string): Promise<void> {
  await world.connect(source, [identifier])
  world.join(source, source + 1000)
}

describe('server composition: the barrier first', () => {
  it('registers playerConnecting before anything else is built', async () => {
    expect(world.events.handlers.has('playerConnecting')).toBe(false)
    await world.compose()
    expect([...world.events.handlers.keys()][0]).toBe('playerConnecting')
  })

  it('builds the native adapters only once playerConnecting is registered', async () => {
    await world.compose()
    expect(world.gateRegisteredWhenAdaptersBuilt()).toBe(true)
  })

  it('refuses a connection, with one line, when building a native adapter throws', async () => {
    world.failAdapters = true
    await world.compose()
    expect(world.printed).toEqual([`${COMPOSITION_FAILED_LINE}: Error: adapters unavailable`])
    const refused = await world.connect(1, [LICENSE_IDENTIFIER])
    expect(refused.dones()).toHaveLength(1)
    expect(doneOf(refused)).toEqual([UNAVAILABLE_FALLBACK])
  })

  it('still writes its line when the adapter failure cannot be turned into text', async () => {
    world.failAdapters = true
    world.adapterFailure = Object.create(null)
    await expect(world.compose()).resolves.toBeUndefined()
    expect(world.printed).toEqual([`${COMPOSITION_FAILED_LINE}: ${UNREADABLE_ERROR}`])
  })

  it('refuses a connection, with one line, when the composition throws, unless the player has the bypass right', async () => {
    world.failCommandRegistration = true
    await world.compose()
    expect(world.printed).toEqual([`${COMPOSITION_FAILED_LINE}: Error: RegisterCommand is unavailable`])
    const refused = await world.connect(1, [LICENSE_IDENTIFIER])
    expect(refused.dones()).toHaveLength(1)
    expect(doneOf(refused)).toEqual([UNAVAILABLE_FALLBACK])
    world.events.aces.set(2, new Set(['omk_access.bypass']))
    const bypassing = await world.connect(2, [OTHER_LICENSE])
    expect(doneOf(bypassing)).toEqual([])
  })

  it('lets everybody in when the whitelist and the queue are off', async () => {
    await world.compose()
    expect(world.printed).toEqual([])
    expect(doneOf(await world.connect(1, [LICENSE_IDENTIFIER]))).toEqual([])
  })
})

describe('server composition: the queue', () => {
  it('makes a second player wait, then lets him in at the tick after the first one left', async () => {
    await startQueue(1)
    await seat(1, SEATED)
    const waiting = await world.connect(2, [LICENSE_IDENTIFIER])
    expect(doneOf(waiting)).toBeNull()
    expect(waiting.updates().length).toBeGreaterThan(0)
    world.tick()
    expect(doneOf(waiting)).toBeNull()
    world.leave(1001)
    world.tick()
    expect(doneOf(waiting)).toEqual([])
  })

  it('applies the queue setting stored at startup, without any command', async () => {
    world.kvp.setString('settings', JSON.stringify({ whitelistEnabled: false, queueEnabled: true }))
    world.convars.set('omk_access_queue_slots', '1')
    await world.compose()
    await seat(1, SEATED)
    expect(doneOf(await world.connect(2, [LICENSE_IDENTIFIER]))).toBeNull()
  })

  it('counts a player admitted by the queue once when playerJoining brings his final source (C1)', async () => {
    await world.compose()
    world.console('queue on')
    world.makeAdmin(ADMIN_SOURCE)
    await world.connect(1, [LICENSE_IDENTIFIER])
    const occupiedOf = (): number => {
      const response = world.ask(ADMIN_SOURCE, { kind: RequestKind.QueuePage, page: 1 }) as Extract<AccessResponse, { outcome: 'done' }>
      return (response.data as { view: { occupied: number } }).view.occupied
    }
    expect(occupiedOf()).toBe(1)
    world.join(1, 77)
    expect(occupiedOf()).toBe(1)
  })

  it('refuses at admission a waiting player removed from the whitelist by the console, and gives the place to the next one (I3)', async () => {
    world.convars.set('omk_access_queue_slots', '1')
    await world.compose()
    world.console(`whitelist add ${SEATED}`)
    world.console(`whitelist add ${LICENSE_IDENTIFIER}`)
    world.console(`whitelist add ${OTHER_LICENSE}`)
    world.console('whitelist on')
    world.console('queue on')
    await seat(1, SEATED)
    const removed = await world.connect(2, [LICENSE_IDENTIFIER])
    const next = await world.connect(3, [OTHER_LICENSE])
    world.console(`whitelist remove ${LICENSE_IDENTIFIER}`)
    world.leave(1001)
    world.tick()
    world.tick()
    expect(doneOf(removed)).toEqual([whitelistRefusalOf(LICENSE_IDENTIFIER)])
    expect(doneOf(next)).toEqual([])
  })

  it('refuses at admission a waiting player without a record when the whitelist is switched on during the wait (I3)', async () => {
    await startQueue(1)
    await seat(1, SEATED)
    const waiting = await world.connect(2, [LICENSE_IDENTIFIER])
    world.console(`whitelist add ${SEATED}`)
    world.console('whitelist on')
    world.leave(1001)
    world.tick()
    expect(doneOf(waiting)).toEqual([whitelistRefusalOf(LICENSE_IDENTIFIER)])
  })

  it('lets a waiting player who got a level from the console pass first at the next tick (D26)', async () => {
    world.convars.set('omk_access_priorities', 'vip:50')
    await startQueue(1)
    await seat(1, SEATED)
    const first = await world.connect(2, [LICENSE_IDENTIFIER])
    const second = await world.connect(3, [OTHER_LICENSE])
    world.console(`priority ${OTHER_LICENSE} vip`)
    world.leave(1001)
    world.tick()
    expect(doneOf(second)).toEqual([])
    expect(doneOf(first)).toBeNull()
  })

  it('sends the answer of the real request channel to a player, and refuses a player without the right', async () => {
    await world.compose()
    world.makeAdmin(ADMIN_SOURCE)
    expect(world.ask(ADMIN_SOURCE, { kind: RequestKind.AdminStatus })).toMatchObject({ outcome: Outcome.Done, data: { admin: true } })
    expect(world.ask(4, { kind: RequestKind.ListPage, page: 1 })).toMatchObject({ outcome: Outcome.Forbidden })
  })

  it('stops the queue and tells the waiting players when the resource stops', async () => {
    await startQueue(1)
    await seat(1, SEATED)
    const waiting = await world.connect(2, [LICENSE_IDENTIFIER])
    world.events.emit('onResourceStop', 'omk_access')
    expect(doneOf(waiting)?.[0]).toBeDefined()
    expect(waiting.dones()[0]?.kind).toBe(FivemCallKind.Done)
  })
})

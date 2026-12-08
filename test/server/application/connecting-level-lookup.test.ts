import { describe, expect, it } from 'vitest'
import type { OriginLevelLookup } from '../../../src/server/application/connecting-group-lookup'
import { ConnectingGroups, LevelOrigin } from '../../../src/server/application/connecting-groups'
import { CONNECTING_LEVEL_WAIT_MS, createConnectingLevelLookup } from '../../../src/server/application/connecting-level-lookup'
import { ManualClock } from '../../support/fake-ports'
import { createFakeTimer, type FakeTimer } from '../../support/fake-timer'

const SOURCE = 65_536

class FakeOriginLookup implements OriginLevelLookup {
  readonly startedAt: number[] = []
  isWanted = true
  private readonly pending: { resolve: (level: string | null) => void, reject: (error: unknown) => void }[] = []

  constructor(readonly origin: LevelOrigin, private readonly clock: ManualClock) {}

  wanted(): boolean {
    return this.isWanted
  }

  levelOf(): Promise<string | null> {
    this.startedAt.push(this.clock.now())
    return new Promise((resolve, reject) => { this.pending.push({ resolve, reject }) })
  }

  answer(level: string | null): void {
    this.pending.forEach((lookup) => { lookup.resolve(level) })
  }

  fail(error: Error): void {
    this.pending.forEach((lookup) => { lookup.reject(error) })
  }
}

interface LevelWorld {
  readonly clock: ManualClock
  readonly timer: FakeTimer
  readonly groups: ConnectingGroups
  readonly group: FakeOriginLookup
  readonly discord: FakeOriginLookup
  queueEnabled: boolean
}

function levelWorld(): LevelWorld {
  const clock = new ManualClock()
  return {
    clock,
    timer: createFakeTimer(),
    groups: new ConnectingGroups(clock),
    group: new FakeOriginLookup(LevelOrigin.Group, clock),
    discord: new FakeOriginLookup(LevelOrigin.Discord, clock),
    queueEnabled: true,
  }
}

function lookupOf(world: LevelWorld): ReturnType<typeof createConnectingLevelLookup> {
  return createConnectingLevelLookup({
    groups: world.groups,
    timer: world.timer,
    queueEnabled: () => world.queueEnabled,
    origins: [world.group, world.discord],
  })
}

async function settledState(promise: Promise<void>): Promise<string> {
  const marker = Symbol('pending')
  const outcome = await Promise.race([promise.then(() => 'resolved', () => 'rejected'), Promise.resolve(marker)])
  return outcome === marker ? 'pending' : String(outcome)
}

describe('connecting level lookup', () => {
  it('is wanted while the queue is on and at least one origin is wanted', () => {
    const world = levelWorld()
    const lookup = lookupOf(world)
    expect(lookup.wanted()).toBe(true)
    world.group.isWanted = false
    expect(lookup.wanted()).toBe(true)
    world.discord.isWanted = false
    expect(lookup.wanted()).toBe(false)
    world.group.isWanted = true
    world.queueEnabled = false
    expect(lookup.wanted()).toBe(false)
  })

  it('starts both lookups together, before either one answers', () => {
    const world = levelWorld()
    const startedAt = world.clock.now()
    void lookupOf(world).lookUp(SOURCE)
    world.clock.advance(1)
    expect(world.group.startedAt).toEqual([startedAt])
    expect(world.discord.startedAt).toEqual([startedAt])
  })

  it('keeps the level of each origin, the strongest one chosen later by the queue', async () => {
    const world = levelWorld()
    const done = lookupOf(world).lookUp(SOURCE)
    world.group.answer('vip')
    world.discord.answer('staff')
    await done
    expect(world.groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip', 'staff'])
    expect(world.timer.pending()).toBe(0)
  })

  it('asks no origin that is not wanted', async () => {
    const world = levelWorld()
    world.discord.isWanted = false
    const done = lookupOf(world).lookUp(SOURCE)
    world.group.answer('vip')
    await done
    expect(world.discord.startedAt).toEqual([])
    expect(world.groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip'])
  })

  it(`stops waiting after ${CONNECTING_LEVEL_WAIT_MS} ms for a lookup that never settles, keeping the levels already known`, async () => {
    const world = levelWorld()
    const done = lookupOf(world).lookUp(SOURCE)
    world.group.answer('vip')
    await Promise.resolve()
    expect(await settledState(done)).toBe('pending')
    world.timer.advance(CONNECTING_LEVEL_WAIT_MS - 1)
    expect(await settledState(done)).toBe('pending')
    world.timer.advance(1)
    await done
    expect(world.timer.delays).toEqual([CONNECTING_LEVEL_WAIT_MS])
    expect(world.groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip'])
  })

  it('ignores a level that arrives after the wait', async () => {
    const world = levelWorld()
    const done = lookupOf(world).lookUp(SOURCE)
    world.timer.advance(CONNECTING_LEVEL_WAIT_MS)
    await done
    world.discord.answer('staff')
    await Promise.resolve()
    expect(world.groups.keepLevelsWhileQueued(SOURCE)).toEqual([])
  })

  it('keeps the level of the other origin and rejects with the error when one origin fails', async () => {
    const world = levelWorld()
    const done = lookupOf(world).lookUp(SOURCE)
    world.discord.fail(new Error('discord down'))
    world.group.answer('vip')
    await expect(done).rejects.toThrow('discord down')
    expect(world.groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip'])
  })

  it('drops the levels of an earlier connection of the same source before asking again', async () => {
    const world = levelWorld()
    world.groups.remember(SOURCE, LevelOrigin.Discord, 'staff')
    const done = lookupOf(world).lookUp(SOURCE)
    world.group.answer(null)
    world.discord.answer(null)
    await done
    expect(world.groups.keepLevelsWhileQueued(SOURCE)).toEqual([])
  })

  it('forgets a source', () => {
    const world = levelWorld()
    world.groups.remember(SOURCE, LevelOrigin.Group, 'vip')
    lookupOf(world).forget(SOURCE)
    expect(world.groups.keepLevelsWhileQueued(SOURCE)).toEqual([])
  })
})

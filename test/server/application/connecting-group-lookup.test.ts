import { describe, expect, it } from 'vitest'
import { ConnectingGroups } from '../../../src/server/application/connecting-groups'
import { createConnectingGroupLookup, NO_CONNECTING_GROUP_LOOKUP, type ConnectingGroupPorts } from '../../../src/server/application/connecting-group-lookup'
import type { FrameworkBridge } from '../../../src/server/application/ports'
import { FakeIdentity, LICENSE_IDENTIFIER, ManualClock } from '../../support/fake-ports'

const SOURCE = 65_536

interface LookupWorld {
  readonly ports: ConnectingGroupPorts
  readonly asked: (readonly string[])[]
  answer: string | null
  queueEnabled: boolean
  levelOfGroup: ReadonlyMap<string, string>
}

function lookupWorld(): LookupWorld {
  const identity = new FakeIdentity()
  identity.identifiers.set(SOURCE, [LICENSE_IDENTIFIER])
  const asked: (readonly string[])[] = []
  const world = {
    asked,
    answer: 'vip' as string | null,
    queueEnabled: true,
    levelOfGroup: new Map([['vip', 'vip']]) as ReadonlyMap<string, string>,
  }
  const bridge: FrameworkBridge = {
    groupOf: () => null,
    groupOfConnecting: (identifiers) => {
      asked.push(identifiers)
      return Promise.resolve(world.answer)
    },
  }
  const ports: ConnectingGroupPorts = {
    bridge,
    identity,
    groups: new ConnectingGroups(new ManualClock()),
    queueEnabled: () => world.queueEnabled,
    levelOfGroup: () => world.levelOfGroup,
  }
  return Object.assign(world, { ports })
}

describe('connecting group lookup', () => {
  it('is wanted only while the queue is on and a group has a level', () => {
    const world = lookupWorld()
    const lookup = createConnectingGroupLookup(world.ports)
    expect(lookup.wanted()).toBe(true)
    world.queueEnabled = false
    expect(lookup.wanted()).toBe(false)
    world.queueEnabled = true
    world.levelOfGroup = new Map()
    expect(lookup.wanted()).toBe(false)
  })

  it('asks the bridge with the identifiers of the source and remembers the level of the group', async () => {
    const world = lookupWorld()
    await createConnectingGroupLookup(world.ports).lookUp(SOURCE)
    expect(world.asked).toEqual([[LICENSE_IDENTIFIER]])
    expect(world.ports.groups.keepLevelWhileQueued(SOURCE)).toBe('vip')
  })

  it('remembers nothing without a group, or for a group without a level', async () => {
    const world = lookupWorld()
    world.answer = null
    await createConnectingGroupLookup(world.ports).lookUp(SOURCE)
    world.answer = 'user'
    await createConnectingGroupLookup(world.ports).lookUp(SOURCE)
    expect(world.ports.groups.size()).toBe(0)
  })

  it('drops the level of an earlier connection of the same source before asking again', async () => {
    const world = lookupWorld()
    const lookup = createConnectingGroupLookup(world.ports)
    await lookup.lookUp(SOURCE)
    world.answer = null
    await lookup.lookUp(SOURCE)
    expect(world.ports.groups.keepLevelWhileQueued(SOURCE)).toBeNull()
    expect(world.ports.groups.size()).toBe(0)
  })

  it('forgets a source', async () => {
    const world = lookupWorld()
    const lookup = createConnectingGroupLookup(world.ports)
    await lookup.lookUp(SOURCE)
    lookup.forget(SOURCE)
    expect(world.ports.groups.keepLevelWhileQueued(SOURCE)).toBeNull()
  })

  it('has a neutral lookup that is never wanted', async () => {
    expect(NO_CONNECTING_GROUP_LOOKUP.wanted()).toBe(false)
    await expect(NO_CONNECTING_GROUP_LOOKUP.lookUp(SOURCE)).resolves.toBeUndefined()
    expect(() => NO_CONNECTING_GROUP_LOOKUP.forget(SOURCE)).not.toThrow()
  })
})

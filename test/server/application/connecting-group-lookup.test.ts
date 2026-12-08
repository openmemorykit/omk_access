import { describe, expect, it } from 'vitest'
import { createGroupLevelLookup, NO_GROUP_LEVEL_LOOKUP, type GroupLevelPorts } from '../../../src/server/application/connecting-group-lookup'
import { LevelOrigin } from '../../../src/server/application/connecting-groups'
import type { FrameworkBridge } from '../../../src/server/application/ports'
import { FakeIdentity, LICENSE_IDENTIFIER } from '../../support/fake-ports'

const SOURCE = 65_536

interface LookupWorld {
  readonly ports: GroupLevelPorts
  readonly asked: (readonly string[])[]
  answer: string | null
  levelOfGroup: ReadonlyMap<string, string>
}

function lookupWorld(): LookupWorld {
  const identity = new FakeIdentity()
  identity.identifiers.set(SOURCE, [LICENSE_IDENTIFIER])
  const asked: (readonly string[])[] = []
  const world = {
    asked,
    answer: 'vip' as string | null,
    levelOfGroup: new Map([['vip', 'vip']]) as ReadonlyMap<string, string>,
  }
  const bridge: FrameworkBridge = {
    groupOf: () => null,
    groupOfConnecting: (identifiers) => {
      asked.push(identifiers)
      return Promise.resolve(world.answer)
    },
  }
  const ports: GroupLevelPorts = {
    bridge,
    identity,
    levelOfGroup: () => world.levelOfGroup,
  }
  return Object.assign(world, { ports })
}

describe('group level lookup', () => {
  it('is wanted only while a group has a level', () => {
    const world = lookupWorld()
    const lookup = createGroupLevelLookup(world.ports)
    expect(lookup.origin).toBe(LevelOrigin.Group)
    expect(lookup.wanted()).toBe(true)
    world.levelOfGroup = new Map()
    expect(lookup.wanted()).toBe(false)
  })

  it('asks the bridge with the identifiers of the source and gives the level of the group', async () => {
    const world = lookupWorld()
    await expect(createGroupLevelLookup(world.ports).levelOf(SOURCE)).resolves.toBe('vip')
    expect(world.asked).toEqual([[LICENSE_IDENTIFIER]])
  })

  it('gives nothing without a group, or for a group without a level', async () => {
    const world = lookupWorld()
    world.answer = null
    await expect(createGroupLevelLookup(world.ports).levelOf(SOURCE)).resolves.toBeNull()
    world.answer = 'user'
    await expect(createGroupLevelLookup(world.ports).levelOf(SOURCE)).resolves.toBeNull()
  })

  it('has a neutral lookup that is never wanted', async () => {
    expect(NO_GROUP_LEVEL_LOOKUP.wanted()).toBe(false)
    await expect(NO_GROUP_LEVEL_LOOKUP.levelOf(SOURCE)).resolves.toBeNull()
  })
})

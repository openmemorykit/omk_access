import { describe, expect, it } from 'vitest'
import { LevelOrigin } from '../../../src/server/application/connecting-groups'
import { createDiscordLevelLookup, type DiscordLevelPorts } from '../../../src/server/application/discord-level-lookup'
import { FakeIdentity, LEVELS, LICENSE_IDENTIFIER } from '../../support/fake-ports'

const SOURCE = 65_536
const DISCORD_USER = '100000000000000001'
const STAFF_ROLE = '200000000000000001'
const VIP_ROLE = '200000000000000002'

interface DiscordWorld {
  readonly identity: FakeIdentity
  readonly asked: string[]
  roles: readonly string[] | null
  levelOfRole: ReadonlyMap<string, string> | null
  readonly ports: DiscordLevelPorts
}

function discordWorld(): DiscordWorld {
  const identity = new FakeIdentity()
  identity.identifiers.set(SOURCE, [LICENSE_IDENTIFIER, `discord:${DISCORD_USER}`])
  const world = {
    identity,
    asked: [] as string[],
    roles: [VIP_ROLE, STAFF_ROLE] as readonly string[] | null,
    levelOfRole: new Map([[STAFF_ROLE, 'staff'], [VIP_ROLE, 'vip']]) as ReadonlyMap<string, string> | null,
  }
  const ports: DiscordLevelPorts = {
    identity,
    roles: {
      rolesOf: (discordUserId) => {
        world.asked.push(discordUserId)
        return Promise.resolve(world.roles)
      },
    },
    levelOfRole: () => world.levelOfRole,
    levels: () => LEVELS,
  }
  return Object.assign(world, { ports })
}

describe('discord level lookup', () => {
  it('is wanted only while the Discord settings are valid', () => {
    const world = discordWorld()
    const lookup = createDiscordLevelLookup(world.ports)
    expect(lookup.origin).toBe(LevelOrigin.Discord)
    expect(lookup.wanted()).toBe(true)
    world.levelOfRole = null
    expect(lookup.wanted()).toBe(false)
  })

  it('asks the roles of the Discord user of the source and gives the strongest level', async () => {
    const world = discordWorld()
    await expect(createDiscordLevelLookup(world.ports).levelOf(SOURCE)).resolves.toBe('staff')
    expect(world.asked).toEqual([DISCORD_USER])
  })

  it('asks nothing for a player without a discord identifier', async () => {
    const world = discordWorld()
    world.identity.identifiers.set(SOURCE, [LICENSE_IDENTIFIER])
    await expect(createDiscordLevelLookup(world.ports).levelOf(SOURCE)).resolves.toBeNull()
    expect(world.asked).toEqual([])
  })

  it('gives no level when Discord gives no roles, or roles without a level', async () => {
    const world = discordWorld()
    world.roles = null
    await expect(createDiscordLevelLookup(world.ports).levelOf(SOURCE)).resolves.toBeNull()
    world.roles = ['300000000000000003']
    await expect(createDiscordLevelLookup(world.ports).levelOf(SOURCE)).resolves.toBeNull()
  })

  it('gives no level when the settings went invalid during the lookup', async () => {
    const world = discordWorld()
    const lookup = createDiscordLevelLookup(world.ports)
    world.levelOfRole = null
    await expect(lookup.levelOf(SOURCE)).resolves.toBeNull()
    expect(world.asked).toEqual([])
  })
})

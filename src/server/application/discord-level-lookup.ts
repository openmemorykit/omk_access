import type { PriorityLevel } from '../../shared/access-types'
import { discordUserIdOf } from '../domain/identifier-format'
import { strongestRoleLevel } from '../domain/role-levels'
import type { OriginLevelLookup } from './connecting-group-lookup'
import { LevelOrigin } from './connecting-groups'
import type { DiscordRoles, PlayerIdentity } from './ports'

export interface DiscordLevelPorts {
  readonly identity: PlayerIdentity
  readonly roles: DiscordRoles
  readonly levelOfRole: () => ReadonlyMap<string, string> | null
  readonly levels: () => readonly PriorityLevel[]
}

async function strongestLevelOf(ports: DiscordLevelPorts, source: number): Promise<string | null> {
  const levelOfRole = ports.levelOfRole()
  const discordUserId = discordUserIdOf(ports.identity.identifiersOf(source))
  if (levelOfRole === null || discordUserId === null) return null
  const roles = await ports.roles.rolesOf(discordUserId)
  return roles === null ? null : strongestRoleLevel(roles, levelOfRole, ports.levels())
}

export function createDiscordLevelLookup(ports: DiscordLevelPorts): OriginLevelLookup {
  return {
    origin: LevelOrigin.Discord,
    wanted: () => ports.levelOfRole() !== null,
    levelOf: (source) => strongestLevelOf(ports, source),
  }
}

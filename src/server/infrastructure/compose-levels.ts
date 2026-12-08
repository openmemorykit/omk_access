import type { ConvarSource } from '@openmemorykit/core/shared'
import type { PriorityLevel } from '../../shared/access-types'
import type { ConnectingGroupLookup, OriginLevelLookup } from '../application/connecting-group-lookup'
import { ConnectingGroups } from '../application/connecting-groups'
import { createConnectingLevelLookup } from '../application/connecting-level-lookup'
import { createDiscordLevelLookup } from '../application/discord-level-lookup'
import type { Clock, HttpGet, PlayerIdentity, Timer, Translate } from '../application/ports'
import { createDiscordLog } from './console-log'
import { createDiscordConfig } from './discord-config'
import { createDiscordRoles } from './discord-roles'
import type { DiscordStatusSource } from './discord-status'
import type { Print } from './line-writer'

export interface LevelAdapters {
  readonly convars: ConvarSource
  readonly http: HttpGet
  readonly timer: Timer
  readonly clock: Clock
}

export interface LevelLines {
  readonly print: Print
  readonly translate: Translate
  readonly levels: () => readonly PriorityLevel[]
}

export interface LevelParts {
  readonly groups: ConnectingGroups
  readonly discord: DiscordStatusSource
  readonly lookup: (identity: PlayerIdentity, queueEnabled: () => boolean) => ConnectingGroupLookup
}

export function composeLevels({ convars, http, timer, clock }: LevelAdapters, { print, translate, levels }: LevelLines, groupLevelOf: (identity: PlayerIdentity) => OriginLevelLookup): LevelParts {
  const log = createDiscordLog(print, translate, clock)
  const config = createDiscordConfig(convars, levels, log)
  const roles = createDiscordRoles({ http, clock, credentials: () => config.settings(), cacheMs: () => config.cacheMs(), log })
  const levelOfRole = (): ReadonlyMap<string, string> | null => config.settings()?.levelOfRole ?? null
  const groups = new ConnectingGroups(clock)
  return {
    groups,
    discord: { mappedRoleCount: () => levelOfRole()?.size ?? null },
    lookup: (identity, queueEnabled) => createConnectingLevelLookup({
      groups,
      timer,
      queueEnabled,
      origins: [groupLevelOf(identity), createDiscordLevelLookup({ identity, roles, levelOfRole, levels })],
    }),
  }
}

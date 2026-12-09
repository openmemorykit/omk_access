import type { ConvarSource } from '@openmemorykit/core/shared'
import type { PriorityLevel } from '../../shared/access-types'
import { createGroupLevelLookup, NO_GROUP_LEVEL_LOOKUP, type OriginLevelLookup } from '../application/connecting-group-lookup'
import type { AccessControl, Clock, PlayerIdentity, SqlClient, Timer, Translate } from '../application/ports'
import { strongestGroup } from '../domain/group-levels'
import { isAdministratorGroup } from '../domain/group-names'
import { createAccessControl } from './access-control'
import { createFrameworkLog } from './console-log'
import { createEsxBridge, type EsxSettings } from './esx-bridge'
import { createFrameworkConfig, FrameworkKind, type FrameworkConfig } from './framework-config'
import type { Print } from './line-writer'

export interface FrameworkAdapters {
  readonly convars: ConvarSource
  readonly sql: SqlClient
  readonly timer: Timer
  readonly clock: Clock
}

export interface FrameworkLines {
  readonly print: Print
  readonly translate: Translate
  readonly levels: () => readonly PriorityLevel[]
}

export interface FrameworkParts {
  readonly control: AccessControl
  readonly groupLevelOf: (identity: PlayerIdentity) => OriginLevelLookup
}

function esxSettings(config: FrameworkConfig, levels: () => readonly PriorityLevel[]): EsxSettings {
  return {
    identifierForm: () => config.identifierForm(),
    characterSlots: () => config.characterSlots(),
    strongestGroup: (found) => strongestGroup(found, config.levelOfGroup(), levels()),
  }
}

export function composeFramework({ convars, sql, timer, clock }: FrameworkAdapters, { print, translate, levels }: FrameworkLines): FrameworkParts {
  const log = createFrameworkLog(print, translate, clock)
  const config = createFrameworkConfig(convars, levels, log)
  if (config.kind() === FrameworkKind.None) return { control: createAccessControl(), groupLevelOf: () => NO_GROUP_LEVEL_LOOKUP }
  const bridge = createEsxBridge({ sql, timer, settings: esxSettings(config, levels), log })
  return {
    control: createAccessControl((source) => {
      const administratorGroups = config.adminGroups()
      return administratorGroups.length > 0 && isAdministratorGroup(bridge.groupOf(source), administratorGroups)
    }),
    groupLevelOf: (identity) => createGroupLevelLookup({ bridge, identity, levelOfGroup: () => config.levelOfGroup() }),
  }
}

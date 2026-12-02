import type { ConvarSource } from '@openmemorykit/core/shared'
import type { PriorityLevel } from '../../shared/access-types'
import { createConnectingGroupLookup, NO_CONNECTING_GROUP_LOOKUP, type ConnectingGroupLookup } from '../application/connecting-group-lookup'
import { ConnectingGroups } from '../application/connecting-groups'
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
  readonly groups: ConnectingGroups
  readonly lookup: (identity: PlayerIdentity, queueEnabled: () => boolean) => ConnectingGroupLookup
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
  const groups = new ConnectingGroups(clock)
  if (config.kind() === FrameworkKind.None) return { control: createAccessControl(), groups, lookup: () => NO_CONNECTING_GROUP_LOOKUP }
  const bridge = createEsxBridge({ sql, timer, settings: esxSettings(config, levels), log })
  return {
    control: createAccessControl((source) => isAdministratorGroup(bridge.groupOf(source), config.adminGroups())),
    groups,
    lookup: (identity, queueEnabled) => createConnectingGroupLookup({ bridge, identity, groups, queueEnabled, levelOfGroup: () => config.levelOfGroup() }),
  }
}

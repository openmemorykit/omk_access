import { LevelOrigin } from './connecting-groups'
import type { FrameworkBridge, PlayerIdentity } from './ports'

export interface ConnectingGroupLookup {
  wanted(): boolean
  lookUp(source: number): Promise<void>
  forget(source: number): void
}

export interface OriginLevelLookup {
  readonly origin: LevelOrigin
  wanted(): boolean
  levelOf(source: number): Promise<string | null>
}

export interface GroupLevelPorts {
  readonly bridge: FrameworkBridge
  readonly identity: PlayerIdentity
  readonly levelOfGroup: () => ReadonlyMap<string, string>
}

export const NO_GROUP_LEVEL_LOOKUP: OriginLevelLookup = {
  origin: LevelOrigin.Group,
  wanted: () => false,
  levelOf: () => Promise.resolve(null),
}

async function levelOfGroup(ports: GroupLevelPorts, source: number): Promise<string | null> {
  const group = await ports.bridge.groupOfConnecting(ports.identity.identifiersOf(source))
  return group === null ? null : ports.levelOfGroup().get(group) ?? null
}

export function createGroupLevelLookup(ports: GroupLevelPorts): OriginLevelLookup {
  return {
    origin: LevelOrigin.Group,
    wanted: () => ports.levelOfGroup().size > 0,
    levelOf: (source) => levelOfGroup(ports, source),
  }
}

import type { ConnectingGroups } from './connecting-groups'
import type { FrameworkBridge, PlayerIdentity } from './ports'

export interface ConnectingGroupLookup {
  wanted(): boolean
  lookUp(source: number): Promise<void>
  forget(source: number): void
}

export interface ConnectingGroupPorts {
  readonly bridge: FrameworkBridge
  readonly identity: PlayerIdentity
  readonly groups: ConnectingGroups
  readonly queueEnabled: () => boolean
  readonly levelOfGroup: () => ReadonlyMap<string, string>
}

export const NO_CONNECTING_GROUP_LOOKUP: ConnectingGroupLookup = {
  wanted: () => false,
  lookUp: () => Promise.resolve(),
  forget: () => undefined,
}

async function lookUpAndRemember(ports: ConnectingGroupPorts, source: number): Promise<void> {
  ports.groups.forget(source)
  const group = await ports.bridge.groupOfConnecting(ports.identity.identifiersOf(source))
  const level = group === null ? undefined : ports.levelOfGroup().get(group)
  if (level !== undefined) ports.groups.remember(source, level)
}

export function createConnectingGroupLookup(ports: ConnectingGroupPorts): ConnectingGroupLookup {
  return {
    wanted: () => ports.queueEnabled() && ports.levelOfGroup().size > 0,
    lookUp: (source) => lookUpAndRemember(ports, source),
    forget: (source) => { ports.groups.forget(source) },
  }
}

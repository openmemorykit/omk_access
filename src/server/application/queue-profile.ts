import { acceptedIdentifiersOf, firstAcceptedIdentifier } from '../domain/identifier-format'
import type { PlayerRecord } from '../domain/player-record'
import type { AccessContext } from './access-memory'

export interface QueueProfile {
  readonly identifier: string | null
  readonly priorities: readonly string[]
}

export function queueProfile(context: AccessContext, source: number): QueueProfile {
  const accepted = context.ports.config.acceptedKinds()
  const identifiers = acceptedIdentifiersOf(context.ports.identity.identifiersOf(source), accepted)
  const records: ReadonlyMap<string, PlayerRecord> = context.memory.loaded()?.records ?? new Map()
  const priorities = identifiers.flatMap((identifier) => {
    const priority = records.get(identifier)?.priority ?? null
    return priority === null ? [] : [priority]
  })
  const groupLevel = context.ports.groupLevels.keepLevelWhileQueued(source)
  const withGroupLevel = groupLevel === null ? priorities : [...priorities, groupLevel]
  return { identifier: firstAcceptedIdentifier(identifiers, accepted), priorities: withGroupLevel }
}

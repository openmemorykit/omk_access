import type { PlayerRecord } from '../domain/player-record'
import type { AccessContext } from './access-memory'

export function loadedRecords(context: AccessContext): readonly PlayerRecord[] {
  return [...(context.memory.loaded()?.records.values() ?? [])]
}

import type { PriorityLevel } from '../../../shared'

export interface PlayerLevel {
  readonly weight: number
  readonly levelName: string | null
}

export const NO_LEVEL: PlayerLevel = { weight: 0, levelName: null }

export function strongestLevel(priorities: readonly string[], levels: readonly PriorityLevel[]): PlayerLevel {
  return levels
    .filter((level) => priorities.includes(level.name))
    .reduce<PlayerLevel>((strongest, level) => (level.weight > strongest.weight ? { weight: level.weight, levelName: level.name } : strongest), NO_LEVEL)
}

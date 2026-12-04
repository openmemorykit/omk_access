import type { PriorityLevel } from '../../shared/access-types'
import { isGroupName } from './group-names'
import { parseLevelPairs } from './level-pairs'

export interface ParsedGroupLevels {
  readonly levelOfGroup: ReadonlyMap<string, string>
  readonly invalid: readonly string[]
  readonly unknownLevel: readonly string[]
}

export function parseGroupLevels(raw: string, levels: readonly PriorityLevel[]): ParsedGroupLevels {
  const { levelOfKey, invalid, unknownLevel } = parseLevelPairs(raw, levels, isGroupName)
  return { levelOfGroup: levelOfKey, invalid, unknownLevel }
}

function weightOf(group: string, levelOfGroup: ReadonlyMap<string, string>, levels: readonly PriorityLevel[]): number {
  const levelName = levelOfGroup.get(group)
  return levels.find((level) => level.name === levelName)?.weight ?? 0
}

export function strongestGroup(groups: readonly string[], levelOfGroup: ReadonlyMap<string, string>, levels: readonly PriorityLevel[]): string | null {
  return groups.reduce<string | null>((strongest, group) => {
    if (strongest === null) return group
    return weightOf(group, levelOfGroup, levels) > weightOf(strongest, levelOfGroup, levels) ? group : strongest
  }, null)
}

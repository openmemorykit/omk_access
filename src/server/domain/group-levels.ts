import type { PriorityLevel } from '../../shared/access-types'
import { isGroupName } from './group-names'
import { isConfiguredLevel } from './priority-levels'

export interface ParsedGroupLevels {
  readonly levelOfGroup: ReadonlyMap<string, string>
  readonly invalid: readonly string[]
  readonly unknownLevel: readonly string[]
}

const PAIR_SEPARATOR = /\s+/
const PAIR_PATTERN = /^(?<group>[^:]+):(?<level>[^:]+)$/

interface GroupLevel {
  readonly group: string
  readonly level: string
}

function pairOf(pair: string): GroupLevel | null {
  const parts = PAIR_PATTERN.exec(pair)?.groups
  const group = parts?.['group']
  const level = parts?.['level']
  if (group === undefined || level === undefined || !isGroupName(group)) return null
  return { group, level }
}

export function parseGroupLevels(raw: string, levels: readonly PriorityLevel[]): ParsedGroupLevels {
  const levelOfGroup = new Map<string, string>()
  const invalid: string[] = []
  const unknownLevel: string[] = []
  for (const pair of raw.split(PAIR_SEPARATOR).filter((word) => word.length > 0)) {
    const parsed = pairOf(pair)
    if (parsed === null || levelOfGroup.has(parsed.group)) invalid.push(pair)
    else if (!isConfiguredLevel(levels, parsed.level)) unknownLevel.push(pair)
    else levelOfGroup.set(parsed.group, parsed.level)
  }
  return { levelOfGroup, invalid, unknownLevel }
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

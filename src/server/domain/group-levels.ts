import type { PriorityLevel } from '../../shared/access-types'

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

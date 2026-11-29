import type { PriorityLevel } from '../../shared'
import type { Translate } from './translate'

export const PriorityOption = { None: 'priority.none', LevelPrefix: 'priority.level.' } as const

export interface CycleOption {
  readonly id: string
  readonly label: string
}

export const optionIdOf = (levelName: string): string => `${PriorityOption.LevelPrefix}${levelName}`

export function priorityOfOption(optionId: string): string | null | undefined {
  if (optionId === PriorityOption.None) return null
  const name = optionId.startsWith(PriorityOption.LevelPrefix) ? optionId.slice(PriorityOption.LevelPrefix.length) : ''
  return name.length === 0 ? undefined : name
}

export function levelOptions(levels: readonly PriorityLevel[]): CycleOption[] {
  return [...levels].sort((left, right) => left.weight - right.weight).map((level) => ({ id: optionIdOf(level.name), label: level.name }))
}

export function noneOption(translate: Translate): CycleOption {
  return { id: PriorityOption.None, label: translate('ui.entry.priorityNone') }
}

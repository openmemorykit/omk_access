import type { PriorityLevel } from '../../shared/access-types'
import { PRIORITY_LEVELS_MAX, PRIORITY_NAME_PATTERN, PRIORITY_WEIGHT_MAX, PRIORITY_WEIGHT_MIN } from '../../shared/limits'
import { SettingKeyword } from './setting-keywords'

export const NO_LEVEL_NAME = SettingKeyword.None

export interface ParsedPriorityLevels {
  readonly levels: readonly PriorityLevel[]
  readonly rejected: readonly string[]
}

const PAIR_SEPARATOR = /\s+/
const PAIR_PATTERN = /^(?<name>[^:]+):(?<weight>[0-9]+)$/

function levelOf(pair: string): PriorityLevel | null {
  const parts = PAIR_PATTERN.exec(pair)?.groups
  const name = parts?.['name']
  const weightText = parts?.['weight']
  if (name === undefined || weightText === undefined) return null
  if (!PRIORITY_NAME_PATTERN.test(name) || name === NO_LEVEL_NAME) return null
  const weight = Number(weightText)
  if (weight < PRIORITY_WEIGHT_MIN || weight > PRIORITY_WEIGHT_MAX) return null
  return { name, weight }
}

function accepts(levels: readonly PriorityLevel[], level: PriorityLevel | null): level is PriorityLevel {
  if (level === null || levels.length >= PRIORITY_LEVELS_MAX) return false
  return !levels.some((kept) => kept.name === level.name)
}

export function parsePriorityLevels(raw: string): ParsedPriorityLevels {
  const pairs = raw.split(PAIR_SEPARATOR).filter((pair) => pair.length > 0)
  const levels: PriorityLevel[] = []
  const rejected: string[] = []
  for (const pair of pairs) {
    const level = levelOf(pair)
    if (accepts(levels, level)) levels.push(level)
    else rejected.push(pair)
  }
  const byWeightDescending = [...levels].sort((left, right) => right.weight - left.weight)
  return { levels: byWeightDescending, rejected }
}

export function isConfiguredLevel(levels: readonly PriorityLevel[], name: string): boolean {
  return levels.some((level) => level.name === name)
}

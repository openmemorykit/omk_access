import type { PriorityLevel } from '../../shared/access-types'
import { isConfiguredLevel } from './priority-levels'

export interface ParsedLevelPairs {
  readonly levelOfKey: ReadonlyMap<string, string>
  readonly invalid: readonly string[]
  readonly unknownLevel: readonly string[]
}

const PAIR_SEPARATOR = /\s+/
const PAIR_PATTERN = /^(?<key>[^:]+):(?<level>[^:]+)$/

interface KeyLevel {
  readonly key: string
  readonly level: string
}

function pairOf(pair: string, isKey: (key: string) => boolean): KeyLevel | null {
  const parts = PAIR_PATTERN.exec(pair)?.groups
  const key = parts?.['key']
  const level = parts?.['level']
  if (key === undefined || level === undefined || !isKey(key)) return null
  return { key, level }
}

export function parseLevelPairs(raw: string, levels: readonly PriorityLevel[], isKey: (key: string) => boolean): ParsedLevelPairs {
  const levelOfKey = new Map<string, string>()
  const invalid: string[] = []
  const unknownLevel: string[] = []
  for (const pair of raw.split(PAIR_SEPARATOR).filter((word) => word.length > 0)) {
    const parsed = pairOf(pair, isKey)
    if (parsed === null || levelOfKey.has(parsed.key)) invalid.push(pair)
    else if (!isConfiguredLevel(levels, parsed.level)) unknownLevel.push(pair)
    else levelOfKey.set(parsed.key, parsed.level)
  }
  return { levelOfKey, invalid, unknownLevel }
}

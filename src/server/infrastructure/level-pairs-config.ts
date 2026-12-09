import type { ConvarSource } from '@openmemorykit/core/shared'
import type { PriorityLevel } from '../../shared/access-types'
import { parseLevelPairs } from '../domain/level-pairs'
import type { PolledWarningMemory } from './config'

const LEVEL_NAMES_SEPARATOR = '\u0000'

export interface LevelPairsReading {
  readonly source: ConvarSource
  readonly memory: PolledWarningMemory
}

export interface LevelPairsWarnings {
  invalid(pair: string, position: number): void
  unknownLevel(pair: string, position: number): void
}

export function readLevelPairs(reading: LevelPairsReading, name: string, known: readonly PriorityLevel[], isKey: (key: string) => boolean, warnings: LevelPairsWarnings): ReadonlyMap<string, string> {
  const raw = reading.source.read(name) ?? ''
  const { levelOfKey, invalid, unknownLevel } = parseLevelPairs(raw, known, isKey)
  if (invalid.length + unknownLevel.length === 0) reading.memory.forget(name)
  else {
    reading.memory.reportOncePerValue(name, [raw, ...known.map((level) => level.name)].join(LEVEL_NAMES_SEPARATOR), () => {
      invalid.forEach(({ pair, position }) => { warnings.invalid(pair, position) })
      unknownLevel.forEach(({ pair, position }) => { warnings.unknownLevel(pair, position) })
    })
  }
  return levelOfKey
}

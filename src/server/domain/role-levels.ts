import type { PriorityLevel } from '../../shared/access-types'
import { parseLevelPairs } from './level-pairs'

export interface ParsedRoleLevels {
  readonly levelOfRole: ReadonlyMap<string, string>
  readonly invalid: readonly string[]
  readonly unknownLevel: readonly string[]
}

const DISCORD_ID_PATTERN = /^\d{17,20}$/

export function isDiscordId(text: string): boolean {
  return DISCORD_ID_PATTERN.test(text)
}

export function parseRoleLevels(raw: string, levels: readonly PriorityLevel[]): ParsedRoleLevels {
  const { levelOfKey, invalid, unknownLevel } = parseLevelPairs(raw, levels, isDiscordId)
  return { levelOfRole: levelOfKey, invalid, unknownLevel }
}

export function strongestRoleLevel(roles: readonly string[], levelOfRole: ReadonlyMap<string, string>, levels: readonly PriorityLevel[]): string | null {
  const heldNames = new Set(roles.map((role) => levelOfRole.get(role)))
  const heldLevels = levels.filter((level) => heldNames.has(level.name))
  const strongest = heldLevels.reduce<PriorityLevel | null>((kept, level) => (kept === null || level.weight > kept.weight ? level : kept), null)
  return strongest?.name ?? null
}

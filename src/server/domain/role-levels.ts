import type { PriorityLevel } from '../../shared/access-types'
import { isConfiguredLevel } from './priority-levels'

export interface ParsedRoleLevels {
  readonly levelOfRole: ReadonlyMap<string, string>
  readonly invalid: readonly string[]
  readonly unknownLevel: readonly string[]
}

const DISCORD_ID_PATTERN = /^\d{17,20}$/
const PAIR_SEPARATOR = /\s+/
const PAIR_PATTERN = /^(?<role>[^:]+):(?<level>[^:]+)$/

interface RoleLevel {
  readonly role: string
  readonly level: string
}

export function isDiscordId(text: string): boolean {
  return DISCORD_ID_PATTERN.test(text)
}

function pairOf(pair: string): RoleLevel | null {
  const parts = PAIR_PATTERN.exec(pair)?.groups
  const role = parts?.['role']
  const level = parts?.['level']
  if (role === undefined || level === undefined || !isDiscordId(role)) return null
  return { role, level }
}

export function parseRoleLevels(raw: string, levels: readonly PriorityLevel[]): ParsedRoleLevels {
  const levelOfRole = new Map<string, string>()
  const invalid: string[] = []
  const unknownLevel: string[] = []
  for (const pair of raw.split(PAIR_SEPARATOR).filter((word) => word.length > 0)) {
    const parsed = pairOf(pair)
    if (parsed === null || levelOfRole.has(parsed.role)) invalid.push(pair)
    else if (!isConfiguredLevel(levels, parsed.level)) unknownLevel.push(pair)
    else levelOfRole.set(parsed.role, parsed.level)
  }
  return { levelOfRole, invalid, unknownLevel }
}

export function strongestRoleLevel(roles: readonly string[], levelOfRole: ReadonlyMap<string, string>, levels: readonly PriorityLevel[]): string | null {
  const heldNames = new Set(roles.map((role) => levelOfRole.get(role)))
  const heldLevels = levels.filter((level) => heldNames.has(level.name))
  const strongest = heldLevels.reduce<PriorityLevel | null>((kept, level) => (kept === null || level.weight > kept.weight ? level : kept), null)
  return strongest?.name ?? null
}

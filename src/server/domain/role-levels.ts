import type { PriorityLevel } from '../../shared/access-types'

const DISCORD_ID_PATTERN = /^\d{17,20}$/

export function isDiscordId(text: string): boolean {
  return DISCORD_ID_PATTERN.test(text)
}

export function strongestRoleLevel(roles: readonly string[], levelOfRole: ReadonlyMap<string, string>, levels: readonly PriorityLevel[]): string | null {
  const heldNames = new Set(roles.map((role) => levelOfRole.get(role)))
  const heldLevels = levels.filter((level) => heldNames.has(level.name))
  const strongest = heldLevels.reduce<PriorityLevel | null>((kept, level) => (kept === null || level.weight > kept.weight ? level : kept), null)
  return strongest?.name ?? null
}

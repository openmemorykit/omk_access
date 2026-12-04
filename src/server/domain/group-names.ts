import { SettingKeyword } from './setting-keywords'

export const GROUP_NAME_PATTERN = /^[a-z0-9_]{1,32}$/

export interface ParsedGroupNames {
  readonly groups: readonly string[]
  readonly rejected: readonly string[]
}

const NAME_SEPARATOR = /\s+/

export function isGroupName(value: unknown): value is string {
  return typeof value === 'string' && GROUP_NAME_PATTERN.test(value)
}

export function parseGroupNames(raw: string): ParsedGroupNames {
  const words = raw.split(NAME_SEPARATOR).filter((word) => word.length > 0)
  return { groups: [...new Set(words.filter(isGroupName))], rejected: words.filter((word) => !isGroupName(word)) }
}

function isNoneKeyword(word: string): boolean {
  return word.toLowerCase() === SettingKeyword.None
}

export function parseAdministratorGroupNames(raw: string): ParsedGroupNames {
  const words = raw.split(NAME_SEPARATOR).filter((word) => word.length > 0)
  if (!words.some(isNoneKeyword)) return parseGroupNames(raw)
  return { groups: [], rejected: words.filter((word) => !isNoneKeyword(word)) }
}

export function isAdministratorGroup(group: string | null, administratorGroups: readonly string[]): boolean {
  return group !== null && administratorGroups.includes(group)
}

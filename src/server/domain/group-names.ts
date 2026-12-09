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

function wordsOf(raw: string): readonly string[] {
  return raw.split(NAME_SEPARATOR).filter((word) => word.length > 0)
}

function namesOf(words: readonly string[]): ParsedGroupNames {
  return { groups: [...new Set(words.filter(isGroupName))], rejected: words.filter((word) => !isGroupName(word)) }
}

function isNoneKeyword(word: string): boolean {
  return word.toLowerCase() === SettingKeyword.None
}

export function parseGroupNames(raw: string): ParsedGroupNames {
  return namesOf(wordsOf(raw))
}

export function parseAdministratorGroupNames(raw: string): ParsedGroupNames {
  const words = wordsOf(raw)
  if (!words.some(isNoneKeyword)) return namesOf(words)
  return { groups: [], rejected: words.filter((word) => !isNoneKeyword(word)) }
}

export function isAdministratorGroup(group: string | null, administratorGroups: readonly string[]): boolean {
  return group !== null && administratorGroups.includes(group)
}

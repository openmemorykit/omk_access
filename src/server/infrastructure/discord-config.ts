import type { ConvarSource } from '@openmemorykit/core/shared'
import type { PriorityLevel } from '../../shared/access-types'
import { isDiscordId, parseRoleLevels } from '../domain/role-levels'
import { createPolledWarningMemory, type PolledWarningMemory } from './config'

export const DiscordConvar = {
  Guild: 'omk_access_discord_guild',
  Token: 'omk_access_discord_token',
  RoleLevels: 'omk_access_discord_role_levels',
} as const

export interface DiscordWarnings {
  invalidGuild(raw: string): void
  invalidToken(): void
  invalidRole(entry: string): void
  unknownLevel(pair: string): void
}

export interface DiscordCredentials {
  readonly guild: string
  readonly token: string
}

export interface DiscordSettings extends DiscordCredentials {
  readonly levelOfRole: ReadonlyMap<string, string>
}

export interface DiscordConfig {
  settings(): DiscordSettings | null
}

const TOKEN_PATTERN = /^[A-Za-z0-9._-]{1,200}$/
const LEVEL_NAMES_SEPARATOR = '\u0000'

interface Reading {
  readonly source: ConvarSource
  readonly memory: PolledWarningMemory
  readonly warnings: DiscordWarnings
}

function readChecked(reading: Reading, name: string, isValid: (raw: string) => boolean, warn: (raw: string) => void): string | null {
  const raw = reading.source.read(name)
  if (raw === null || isValid(raw)) {
    reading.memory.forget(name)
    return raw
  }
  reading.memory.reportOncePerValue(name, raw, () => { warn(raw) })
  return null
}

function readLevelOfRole(reading: Reading, known: readonly PriorityLevel[]): ReadonlyMap<string, string> {
  const name = DiscordConvar.RoleLevels
  const raw = reading.source.read(name) ?? ''
  const { levelOfRole, invalid, unknownLevel } = parseRoleLevels(raw, known)
  if (invalid.length + unknownLevel.length === 0) reading.memory.forget(name)
  else {
    reading.memory.reportOncePerValue(name, [raw, ...known.map((level) => level.name)].join(LEVEL_NAMES_SEPARATOR), () => {
      invalid.forEach((pair) => { reading.warnings.invalidRole(pair) })
      unknownLevel.forEach((pair) => { reading.warnings.unknownLevel(pair) })
    })
  }
  return levelOfRole
}

function readSettings(reading: Reading, known: readonly PriorityLevel[]): DiscordSettings | null {
  const guild = readChecked(reading, DiscordConvar.Guild, isDiscordId, (raw) => { reading.warnings.invalidGuild(raw) })
  const token = readChecked(reading, DiscordConvar.Token, (raw) => TOKEN_PATTERN.test(raw), () => { reading.warnings.invalidToken() })
  const levelOfRole = readLevelOfRole(reading, known)
  if (guild === null || token === null || levelOfRole.size === 0) return null
  return { guild, token, levelOfRole }
}

export function createDiscordConfig(source: ConvarSource, levels: () => readonly PriorityLevel[], warnings: DiscordWarnings): DiscordConfig {
  const reading: Reading = { source, memory: createPolledWarningMemory(), warnings }
  return { settings: () => readSettings(reading, levels()) }
}

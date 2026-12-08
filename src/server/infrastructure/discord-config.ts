import { convarInteger, type ConvarSource } from '@openmemorykit/core/shared'
import type { PriorityLevel } from '../../shared/access-types'
import { DISCORD_CACHE_DEFAULT_SECONDS, DISCORD_CACHE_MAX_SECONDS } from '../../shared/limits'
import { isDiscordId } from '../domain/role-levels'
import { createPolledWarningMemory, readPolled, type PolledWarningMemory } from './config'
import { readLevelPairs } from './level-pairs-config'

export const DiscordConvar = {
  Guild: 'omk_access_discord_guild',
  Token: 'omk_access_discord_token',
  RoleLevels: 'omk_access_discord_role_levels',
  CacheSeconds: 'omk_access_discord_cache_seconds',
} as const

export interface DiscordWarnings {
  invalidGuild(): void
  invalidToken(): void
  invalidRole(position: number): void
  unknownLevel(position: number): void
  invalidValue(name: string, raw: string): void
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
  cacheMs(): number
}

const MILLISECONDS_PER_SECOND = 1000
const TOKEN_PATTERN = /^[A-Za-z0-9._-]{1,200}$/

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
  return readLevelPairs(reading, DiscordConvar.RoleLevels, known, isDiscordId, {
    invalid: (_pair, position) => { reading.warnings.invalidRole(position) },
    unknownLevel: (_pair, position) => { reading.warnings.unknownLevel(position) },
  })
}

function readSettings(reading: Reading, known: readonly PriorityLevel[]): DiscordSettings | null {
  const guild = readChecked(reading, DiscordConvar.Guild, isDiscordId, () => { reading.warnings.invalidGuild() })
  const token = readChecked(reading, DiscordConvar.Token, (raw) => TOKEN_PATTERN.test(raw), () => { reading.warnings.invalidToken() })
  const levelOfRole = readLevelOfRole(reading, known)
  if (guild === null || token === null || levelOfRole.size === 0) return null
  return { guild, token, levelOfRole }
}

export function createDiscordConfig(source: ConvarSource, levels: () => readonly PriorityLevel[], warnings: DiscordWarnings): DiscordConfig {
  const reading: Reading = { source, memory: createPolledWarningMemory(), warnings }
  return {
    settings: () => readSettings(reading, levels()),
    cacheMs: () => readPolled(reading, DiscordConvar.CacheSeconds, convarInteger(0, DISCORD_CACHE_MAX_SECONDS), DISCORD_CACHE_DEFAULT_SECONDS) * MILLISECONDS_PER_SECOND,
  }
}

import { version } from '../../../package.json'
import { QUEUE_MAX } from '../../shared/limits'
import type { Clock, DiscordRoles, HttpGet, HttpReply } from '../application/ports'
import { isDiscordId } from '../domain/role-levels'
import type { DiscordCredentials } from './discord-config'
import { interpretReply, ReplyLine, type ReplyOutcome } from './discord-reply'

export const DISCORD_TIMEOUT_MS = 2000
const API_ROOT = 'https://discord.com/api/v10'
const USER_AGENT = `DiscordBot (https://github.com/openmemorykit/omk_access, ${version})`

export interface DiscordRolesLog {
  unauthorized(status: number): void
  failed(status: number | null): void
}

export interface DiscordRolesParts {
  readonly http: HttpGet
  readonly clock: Clock
  readonly credentials: () => DiscordCredentials | null
  readonly cacheMs: () => number
  readonly log: DiscordRolesLog
}

interface CachedRoles {
  readonly roles: readonly string[]
  readonly expiresAt: number
}

interface RolesCache {
  get(key: string): readonly string[] | undefined
  set(key: string, roles: readonly string[]): void
}

function createRolesCache(clock: Clock, cacheMs: () => number): RolesCache {
  const entries = new Map<string, CachedRoles>()
  return {
    get(key) {
      const entry = entries.get(key)
      if (entry === undefined || clock.now() < entry.expiresAt) return entry?.roles
      entries.delete(key)
      return undefined
    },
    set(key, roles) {
      entries.delete(key)
      const duration = cacheMs()
      if (duration <= 0) return
      const oldest = entries.keys().next()
      if (entries.size >= QUEUE_MAX && oldest.done !== true) entries.delete(oldest.value)
      entries.set(key, { roles, expiresAt: clock.now() + duration })
    },
  }
}

async function memberReply(parts: DiscordRolesParts, credentials: DiscordCredentials, discordUserId: string): Promise<HttpReply | null> {
  const url = `${API_ROOT}/guilds/${credentials.guild}/members/${discordUserId}`
  const headers = { Authorization: `Bot ${credentials.token}`, 'User-Agent': USER_AGENT }
  try {
    return await parts.http.get(url, headers, DISCORD_TIMEOUT_MS)
  } catch {
    return null
  }
}

function report(log: DiscordRolesLog, outcome: ReplyOutcome, status: number): void {
  if (outcome.line === ReplyLine.Unauthorized) log.unauthorized(status)
  else if (outcome.line === ReplyLine.Failed) log.failed(status)
}

export function createDiscordRoles(parts: DiscordRolesParts): DiscordRoles {
  const cache = createRolesCache(parts.clock, parts.cacheMs)
  const pause = { until: 0 }
  return {
    async rolesOf(discordUserId) {
      const credentials = parts.credentials()
      if (!isDiscordId(discordUserId) || credentials === null) return null
      const key = `${credentials.guild}/${discordUserId}`
      const cached = cache.get(key)
      if (cached !== undefined) return cached
      if (parts.clock.now() < pause.until) return null
      const reply = await memberReply(parts, credentials, discordUserId)
      if (reply === null) {
        parts.log.failed(null)
        return null
      }
      const outcome = interpretReply(reply)
      pause.until = Math.max(pause.until, parts.clock.now() + outcome.pauseMs)
      report(parts.log, outcome, reply.status)
      if (outcome.roles !== null) cache.set(key, outcome.roles)
      return outcome.roles
    },
  }
}

import { beforeEach, describe, expect, it } from 'vitest'
import { createDiscordLog } from '../../../src/server/infrastructure/console-log'
import { createDiscordConfig, DiscordConvar, type DiscordConfig, type DiscordWarnings } from '../../../src/server/infrastructure/discord-config'
import type { PriorityLevel } from '../../../src/shared'
import { Locale } from '../../../src/server/infrastructure/locale'
import { createTranslate } from '../../../src/server/infrastructure/translate'
import { ManualClock } from '../../support/fake-ports'
import { createFakeConvars, type FakeConvars } from '../../support/fake-fivem-config'

const LEVELS: readonly PriorityLevel[] = [{ name: 'staff', weight: 100 }, { name: 'vip', weight: 50 }]
const GUILD = '123456789012345678'
const FAKE_TOKEN = 'FAKE-test-token.not_a_real.discord-bot-token'
const ROLE_A = '111111111111111111'
const ROLE_B = '222222222222222222'
const PASTED_TOKEN = 'FAKE_TOKEN_NOT_REAL.xxx'

const CACHE_DEFAULT_MS = 30_000
const CACHE_MAX_SECONDS = 300

class RecordingDiscordWarnings implements DiscordWarnings {
  readonly lines: string[] = []
  invalidGuild(): void {
    this.lines.push('guild')
  }
  invalidToken(): void {
    this.lines.push('token')
  }
  invalidRole(position: number): void {
    this.lines.push(`role ${position}`)
  }
  unknownLevel(position: number): void {
    this.lines.push(`level ${position}`)
  }
  invalidValue(name: string, raw: string): void {
    this.lines.push(`value ${name} ${raw}`)
  }
}

let convars: FakeConvars
let warnings: RecordingDiscordWarnings
let levels: readonly PriorityLevel[]
let config: DiscordConfig

function configureAll(): void {
  convars.set(DiscordConvar.Guild, GUILD)
  convars.set(DiscordConvar.Token, FAKE_TOKEN)
  convars.set(DiscordConvar.RoleLevels, `${ROLE_A}:vip ${ROLE_B}:staff`)
}

beforeEach(() => {
  convars = createFakeConvars()
  warnings = new RecordingDiscordWarnings()
  levels = LEVELS
  config = createDiscordConfig(convars.source, () => levels, warnings)
})

describe('Discord convars', () => {
  it('names the convars', () => {
    expect(DiscordConvar).toEqual({
      Guild: 'omk_access_discord_guild',
      Token: 'omk_access_discord_token',
      RoleLevels: 'omk_access_discord_role_levels',
      CacheSeconds: 'omk_access_discord_cache_seconds',
    })
  })

  it('gives the settings when the three convars are valid', () => {
    configureAll()
    expect(config.settings()).toEqual({ guild: GUILD, token: FAKE_TOKEN, levelOfRole: new Map([[ROLE_A, 'vip'], [ROLE_B, 'staff']]) })
    expect(warnings.lines).toEqual([])
  })

  it('is off without a line when nothing is set', () => {
    expect(config.settings()).toBeNull()
    expect(warnings.lines).toEqual([])
  })

  it.each([DiscordConvar.Guild, DiscordConvar.Token, DiscordConvar.RoleLevels])('is off without a line when %s is missing', (name) => {
    configureAll()
    convars.unset(name)
    expect(config.settings()).toBeNull()
    expect(warnings.lines).toEqual([])
  })

  it('reads the convars at every use', () => {
    configureAll()
    expect(config.settings()).not.toBeNull()
    convars.unset(DiscordConvar.Token)
    expect(config.settings()).toBeNull()
  })

  it.each(['1234', 'my-server', `${GUILD}0000`, ` ${GUILD}`])('is off with one line for the guild %j, at every read of the same value', (raw) => {
    configureAll()
    convars.set(DiscordConvar.Guild, raw)
    expect(config.settings()).toBeNull()
    expect(config.settings()).toBeNull()
    expect(warnings.lines).toEqual(['guild'])
  })

  it.each([
    ['a space', `Bot ${FAKE_TOKEN}`],
    ['a line break', `${FAKE_TOKEN}\r\nX-Injected: yes`],
    ['a quote', `${FAKE_TOKEN}"`],
    ['201 characters', 'a'.repeat(201)],
  ])('is off with one line that never holds the token, for a token with %s', (_label, raw) => {
    configureAll()
    convars.set(DiscordConvar.Token, raw)
    expect(config.settings()).toBeNull()
    expect(config.settings()).toBeNull()
    expect(warnings.lines).toEqual(['token'])
  })

  it('accepts a token of 200 characters', () => {
    configureAll()
    convars.set(DiscordConvar.Token, 'a'.repeat(200))
    expect(config.settings()?.token).toHaveLength(200)
  })

  it('warns again when a bad value changes, and forgets it once fixed', () => {
    configureAll()
    convars.set(DiscordConvar.Guild, 'one')
    config.settings()
    convars.set(DiscordConvar.Guild, 'two')
    config.settings()
    convars.set(DiscordConvar.Guild, GUILD)
    expect(config.settings()).not.toBeNull()
    convars.set(DiscordConvar.Guild, 'two')
    config.settings()
    expect(warnings.lines).toEqual(['guild', 'guild', 'guild'])
  })
})

describe('omk_access_discord_role_levels', () => {
  it('ignores a malformed pair with one line, like omk_access_group_levels', () => {
    configureAll()
    convars.set(DiscordConvar.RoleLevels, `${ROLE_A}:vip moderator:staff 1234:vip`)
    expect(config.settings()?.levelOfRole).toEqual(new Map([[ROLE_A, 'vip']]))
    config.settings()
    expect(warnings.lines).toEqual(['role 2', 'role 3'])
  })

  it('ignores a role tied to an unknown level with one line', () => {
    configureAll()
    convars.set(DiscordConvar.RoleLevels, `${ROLE_A}:vip ${ROLE_B}:gold`)
    expect(config.settings()?.levelOfRole).toEqual(new Map([[ROLE_A, 'vip']]))
    config.settings()
    expect(warnings.lines).toEqual(['level 2'])
  })

  it('warns again when the priority levels change', () => {
    configureAll()
    convars.set(DiscordConvar.RoleLevels, `${ROLE_B}:gold`)
    config.settings()
    levels = [...LEVELS, { name: 'donor', weight: 10 }]
    config.settings()
    expect(warnings.lines).toEqual(['level 1', 'level 1'])
  })

  it('is off when no pair is valid', () => {
    configureAll()
    convars.set(DiscordConvar.RoleLevels, `${ROLE_B}:gold`)
    expect(config.settings()).toBeNull()
  })
})

describe('omk_access_discord_cache_seconds', () => {
  it('is 30 seconds when unset, without a line', () => {
    expect(config.cacheMs()).toBe(CACHE_DEFAULT_MS)
    expect(warnings.lines).toEqual([])
  })

  it.each([['0', 0], ['1', 1000], ['45', 45_000], [String(CACHE_MAX_SECONDS), CACHE_MAX_SECONDS * 1000]])('reads %s as %d ms', (raw, expected) => {
    convars.set(DiscordConvar.CacheSeconds, raw)
    expect(config.cacheMs()).toBe(expected)
    expect(warnings.lines).toEqual([])
  })

  it.each(['-1', '1.5', 'abc', String(CACHE_MAX_SECONDS + 1), '99999999999'])('falls back on 30 seconds with one line for %j, at every read of the same value', (raw) => {
    convars.set(DiscordConvar.CacheSeconds, raw)
    expect(config.cacheMs()).toBe(CACHE_DEFAULT_MS)
    expect(config.cacheMs()).toBe(CACHE_DEFAULT_MS)
    expect(warnings.lines).toEqual([`value ${DiscordConvar.CacheSeconds} ${raw}`])
  })

  it('falls back on 30 seconds without a line when the convar is empty', () => {
    convars.set(DiscordConvar.CacheSeconds, '')
    expect(config.cacheMs()).toBe(CACHE_DEFAULT_MS)
    expect(warnings.lines).toEqual([])
  })

  it('does not trim the value, like the other numeric convars: 30 seconds with one line for spaces around 45', () => {
    convars.set(DiscordConvar.CacheSeconds, ' 45 ')
    expect(config.cacheMs()).toBe(CACHE_DEFAULT_MS)
    expect(config.cacheMs()).toBe(CACHE_DEFAULT_MS)
    expect(warnings.lines).toEqual([`value ${DiscordConvar.CacheSeconds}  45 `])
  })

  it('reads the convar at every use', () => {
    convars.set(DiscordConvar.CacheSeconds, '0')
    expect(config.cacheMs()).toBe(0)
    convars.set(DiscordConvar.CacheSeconds, '90')
    expect(config.cacheMs()).toBe(90_000)
    convars.unset(DiscordConvar.CacheSeconds)
    expect(config.cacheMs()).toBe(CACHE_DEFAULT_MS)
  })

  it('does not turn Discord off', () => {
    configureAll()
    convars.set(DiscordConvar.CacheSeconds, 'abc')
    expect(config.settings()).not.toBeNull()
  })
})

describe('Discord convars, secret', () => {
  it.each([DiscordConvar.Guild, DiscordConvar.Token])('never writes the token put by mistake in %s', (name) => {
    const lines: string[] = []
    const log = createDiscordLog((line) => { lines.push(line) }, createTranslate(Locale.English), new ManualClock())
    const loggedConfig = createDiscordConfig(convars.source, () => levels, log)
    configureAll()
    convars.set(name, `${FAKE_TOKEN}!`)
    expect(loggedConfig.settings()).toBeNull()
    expect(lines).toHaveLength(1)
    expect(lines.filter((line) => line.includes('FAKE-test-token'))).toEqual([])
  })

  it.each([
    ['an invalid entry', `${PASTED_TOKEN} ${ROLE_A}:vip`, 1],
    ['an unknown level', `${ROLE_A}:vip ${ROLE_B}:${PASTED_TOKEN}`, 1],
  ])('never writes the token put by mistake in the role levels, as %s', (_label, raw, lineCount) => {
    const lines: string[] = []
    const log = createDiscordLog((line) => { lines.push(line) }, createTranslate(Locale.English), new ManualClock())
    const loggedConfig = createDiscordConfig(convars.source, () => levels, log)
    configureAll()
    convars.set(DiscordConvar.RoleLevels, raw)
    loggedConfig.settings()
    expect(lines).toHaveLength(lineCount)
    expect(lines.filter((line) => line.includes('FAKE_TOKEN_NOT_REAL'))).toEqual([])
  })
})

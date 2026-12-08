import { ONE_LINE_PER_OPERATION_INTERVAL_MS } from '@openmemorykit/core/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { version } from '../../../package.json'
import type { DiscordRoles, HttpGet, HttpReply } from '../../../src/server/application/ports'
import { QUEUE_MAX } from '../../../src/shared/limits'
import { createDiscordLog } from '../../../src/server/infrastructure/console-log'
import type { DiscordCredentials } from '../../../src/server/infrastructure/discord-config'
import { createDiscordRoles, DISCORD_TIMEOUT_MS } from '../../../src/server/infrastructure/discord-roles'
import { Locale } from '../../../src/server/infrastructure/locale'
import { createTranslate } from '../../../src/server/infrastructure/translate'
import { ManualClock } from '../../support/fake-ports'

const GUILD = '123456789012345678'
const OTHER_GUILD = '876543210987654321'
const FAKE_TOKEN = 'FAKE-test-token.not_a_real.discord-bot-token'
const USER = '300000000000000001'
const ROLE_A = '111111111111111111'
const ROLE_B = '222222222222222222'
const SECOND = 1000
const MINUTE = 60 * SECOND
const ANSWERS_WITHOUT_LINE = 1
const CACHE_MS = 30 * SECOND

interface SentGet {
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
  readonly timeoutMs: number
}

type Answer = HttpReply | null | Error

class FakeHttpGet implements HttpGet {
  readonly sent: SentGet[] = []
  next: Answer = reply(200, { roles: [] })

  get(url: string, headers: Readonly<Record<string, string>>, timeoutMs: number): Promise<HttpReply | null> {
    this.sent.push({ url, headers, timeoutMs })
    const answer = this.next
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
  }
}

function reply(status: number, body: unknown, headers: Readonly<Record<string, string>> = {}): HttpReply {
  return { status, body: typeof body === 'string' ? body : JSON.stringify(body), headers }
}

let http: FakeHttpGet
let clock: ManualClock
let lines: string[]
let credentials: DiscordCredentials | null
let cacheMs: number
let roles: DiscordRoles

function userId(index: number): string {
  return `${USER.slice(0, -4)}${String(index).padStart(4, '0')}`
}

beforeEach(() => {
  http = new FakeHttpGet()
  clock = new ManualClock()
  lines = []
  credentials = { guild: GUILD, token: FAKE_TOKEN }
  cacheMs = CACHE_MS
  const log = createDiscordLog((line) => { lines.push(line) }, createTranslate(Locale.English), clock)
  roles = createDiscordRoles({ http, clock, credentials: () => credentials, cacheMs: () => cacheMs, log })
})

describe('Discord roles, request', () => {
  it.each(['12345', '1234567890123456', `${USER}000`, 'discord:300000000000000001', 'abcdefghijklmnopqr', `${USER}/../x`, ''])('sends nothing for the ID %j', async (raw) => {
    expect(await roles.rolesOf(raw)).toBeNull()
    expect(http.sent).toEqual([])
  })

  it('sends nothing while the Discord convars are off', async () => {
    credentials = null
    expect(await roles.rolesOf(USER)).toBeNull()
    expect(http.sent).toEqual([])
  })

  it('asks the member of the guild with the bot token, the User-Agent and a 2 s timeout', async () => {
    await roles.rolesOf(USER)
    expect(http.sent).toEqual([{
      url: `https://discord.com/api/v10/guilds/${GUILD}/members/${USER}`,
      headers: { Authorization: `Bot ${FAKE_TOKEN}`, 'User-Agent': `DiscordBot (https://github.com/openmemorykit/omk_access, ${version})` },
      timeoutMs: 2000,
    }])
    expect(DISCORD_TIMEOUT_MS).toBe(2 * SECOND)
  })
})

describe('Discord roles, replies', () => {
  it('gives the roles of a member', async () => {
    http.next = reply(200, { user: { id: USER }, roles: [ROLE_A, ROLE_B] })
    expect(await roles.rolesOf(USER)).toEqual([ROLE_A, ROLE_B])
    expect(lines).toEqual([])
  })

  it.each([
    ['no roles field', { user: { id: USER } }],
    ['a role that is not an ID', { roles: [ROLE_A, 'moderator'] }],
    ['roles that are not a list', { roles: ROLE_A }],
    ['a body that is not JSON', '<html>'],
  ])('gives null and one line for %s', async (_label, body) => {
    http.next = reply(200, body)
    expect(await roles.rolesOf(USER)).toBeNull()
    expect(lines).toEqual(['Could not read the Discord roles of a connecting player (status 200). The player gets no role level.'])
  })

  it.each([10007, 10013])('gives no role for a 404 with the code %d, and keeps it', async (code) => {
    http.next = reply(404, { message: 'Unknown', code })
    expect(await roles.rolesOf(USER)).toEqual([])
    expect(await roles.rolesOf(USER)).toEqual([])
    expect(http.sent).toHaveLength(1)
    expect(lines).toEqual([])
  })

  it.each([
    ['the code 10004 (unknown guild)', { message: 'Unknown Guild', code: 10004 }],
    ['no readable code', '404: Not Found'],
  ])('gives null, one refusal line and a 60 s pause for a 404 with %s', async (_label, body) => {
    http.next = reply(404, body)
    expect(await roles.rolesOf(USER)).toBeNull()
    expect(lines).toEqual(['Discord refused the bot token or the server (status 404): check omk_access_discord_token and omk_access_discord_guild, and that the bot is on the server. No call to Discord for 60 s.'])
    clock.advance(MINUTE - 1)
    expect(await roles.rolesOf(userId(2))).toBeNull()
    expect(http.sent).toHaveLength(1)
  })

  it.each([401, 403])('gives null for %d, one line per minute, no call for 60 s, then one call', async (status) => {
    http.next = reply(status, { message: 'Unauthorized', code: 0 })
    expect(await roles.rolesOf(USER)).toBeNull()
    clock.advance(MINUTE - 1)
    expect(await roles.rolesOf(USER)).toBeNull()
    expect(await roles.rolesOf(userId(2))).toBeNull()
    expect(http.sent).toHaveLength(1)
    expect(lines).toEqual([`Discord refused the bot token or the server (status ${status}): check omk_access_discord_token and omk_access_discord_guild, and that the bot is on the server. No call to Discord for 60 s.`])
    clock.advance(1)
    expect(await roles.rolesOf(USER)).toBeNull()
    expect(http.sent).toHaveLength(2)
    expect(lines).toHaveLength(2)
    expect(ONE_LINE_PER_OPERATION_INTERVAL_MS).toBeLessThanOrEqual(MINUTE)
  })

  it.each([500, 502, 0])('gives null and one failure line per minute for the status %d', async (status) => {
    http.next = reply(status, '')
    expect(await roles.rolesOf(USER)).toBeNull()
    expect(await roles.rolesOf(USER)).toBeNull()
    expect(http.sent).toHaveLength(2)
    expect(lines).toEqual([`Could not read the Discord roles of a connecting player (status ${status}). The player gets no role level.`])
  })

  it('gives null and one line when the request gets no reply', async () => {
    http.next = null
    expect(await roles.rolesOf(USER)).toBeNull()
    expect(lines).toEqual(['Could not read the Discord roles of a connecting player (no reply). The player gets no role level.'])
  })
})

describe('Discord roles, rate limits', () => {
  async function pausedFor(milliseconds: number): Promise<void> {
    clock.advance(milliseconds - 1)
    http.next = reply(200, { roles: [ROLE_A] })
    expect(await roles.rolesOf(userId(2))).toBeNull()
    expect(http.sent).toHaveLength(1)
    clock.advance(1)
    expect(await roles.rolesOf(userId(2))).toEqual([ROLE_A])
    expect(http.sent).toHaveLength(2)
  }

  it('waits retry_after of the body after a 429, without a line', async () => {
    http.next = reply(429, { message: 'You are being rate limited.', retry_after: 5, global: false }, { 'retry-after': '30' })
    expect(await roles.rolesOf(USER)).toBeNull()
    await pausedFor(5 * SECOND)
    expect(lines).toEqual([])
  })

  it('reads a decimal retry_after', async () => {
    http.next = reply(429, { retry_after: 1.25 })
    await roles.rolesOf(USER)
    await pausedFor(1250)
  })

  it('falls back on the retry-after header', async () => {
    http.next = reply(429, '', { 'retry-after': '3' })
    await roles.rolesOf(USER)
    await pausedFor(3 * SECOND)
  })

  it.each([
    ['a retry_after of one hour', reply(429, { retry_after: 3600 })],
    ['a retry-after header of one hour', reply(429, '', { 'retry-after': '3600' })],
    ['no readable wait', reply(429, { retry_after: 'soon' }, { 'retry-after': '-1' })],
  ])('caps the wait at 60 s for %s', async (_label, answer) => {
    http.next = answer
    await roles.rolesOf(USER)
    await pausedFor(MINUTE)
  })

  it.each([
    ['a retry_after of 0', reply(429, { retry_after: 0 })],
    ['a retry_after under one second', reply(429, { retry_after: 0.2 })],
    ['a retry-after header of 0', reply(429, '', { 'retry-after': '0' })],
  ])('waits at least one second after a 429 with %s', async (_label, answer) => {
    http.next = answer
    await roles.rolesOf(USER)
    await pausedFor(SECOND)
  })

  it('pauses until the bucket resets when no request remains, without a 429', async () => {
    http.next = reply(200, { roles: [ROLE_B] }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset-after': '2' })
    expect(await roles.rolesOf(USER)).toEqual([ROLE_B])
    await pausedFor(2 * SECOND)
  })

  it('caps the bucket pause at 60 s', async () => {
    http.next = reply(200, { roles: [] }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset-after': '3600' })
    await roles.rolesOf(USER)
    await pausedFor(MINUTE)
  })

  it('does not pause while requests remain', async () => {
    http.next = reply(200, { roles: [] }, { 'x-ratelimit-remaining': '4', 'x-ratelimit-reset-after': '2' })
    await roles.rolesOf(USER)
    await roles.rolesOf(userId(2))
    expect(http.sent).toHaveLength(2)
  })
})

describe('Discord roles, cache', () => {
  it('asks once for the same player within the cache duration, and again after', async () => {
    http.next = reply(200, { roles: [ROLE_A] })
    await roles.rolesOf(USER)
    clock.advance(CACHE_MS - 1)
    expect(await roles.rolesOf(USER)).toEqual([ROLE_A])
    expect(http.sent).toHaveLength(1)
    clock.advance(1)
    await roles.rolesOf(USER)
    expect(http.sent).toHaveLength(2)
  })

  it('keeps the answer "not a member" as long as an answer with roles', async () => {
    http.next = reply(404, { message: 'Unknown Member', code: 10007 })
    await roles.rolesOf(USER)
    clock.advance(CACHE_MS - 1)
    await roles.rolesOf(USER)
    expect(http.sent).toHaveLength(1)
    clock.advance(1)
    await roles.rolesOf(USER)
    expect(http.sent).toHaveLength(2)
  })

  it('keeps nothing when the duration is 0', async () => {
    cacheMs = 0
    http.next = reply(200, { roles: [ROLE_A] })
    await roles.rolesOf(USER)
    expect(await roles.rolesOf(USER)).toEqual([ROLE_A])
    expect(http.sent).toHaveLength(2)
  })

  it('reads the duration at every call, so a change applies at once to answers already kept', async () => {
    cacheMs = 10 * MINUTE
    await roles.rolesOf(USER)
    clock.advance(MINUTE)
    await roles.rolesOf(USER)
    expect(http.sent).toHaveLength(1)
    cacheMs = 30 * SECOND
    await roles.rolesOf(USER)
    expect(http.sent).toHaveLength(2)
    cacheMs = 0
    await roles.rolesOf(USER)
    expect(http.sent).toHaveLength(3)
  })

  it('serves an answer kept longer once the duration is raised again', async () => {
    await roles.rolesOf(USER)
    clock.advance(CACHE_MS + 1)
    cacheMs = 10 * MINUTE
    await roles.rolesOf(USER)
    expect(http.sent).toHaveLength(1)
  })

  it('still pauses after a 429 when the duration is 0', async () => {
    cacheMs = 0
    http.next = reply(429, { retry_after: 3 })
    await roles.rolesOf(USER)
    expect(await roles.rolesOf(USER)).toBeNull()
    expect(http.sent).toHaveLength(1)
  })

  it('keeps the guilds apart', async () => {
    await roles.rolesOf(USER)
    credentials = { guild: OTHER_GUILD, token: FAKE_TOKEN }
    await roles.rolesOf(USER)
    expect(http.sent.map((sent) => sent.url)).toEqual([
      `https://discord.com/api/v10/guilds/${GUILD}/members/${USER}`,
      `https://discord.com/api/v10/guilds/${OTHER_GUILD}/members/${USER}`,
    ])
  })

  it('does not keep an unknown answer', async () => {
    http.next = reply(500, '')
    await roles.rolesOf(USER)
    http.next = reply(200, { roles: [ROLE_A] })
    expect(await roles.rolesOf(USER)).toEqual([ROLE_A])
    expect(http.sent).toHaveLength(2)
  })

  it('drops the oldest player once full', async () => {
    for (let index = 0; index <= QUEUE_MAX; index += 1) await roles.rolesOf(userId(index))
    expect(http.sent).toHaveLength(QUEUE_MAX + 1)
    await roles.rolesOf(userId(QUEUE_MAX))
    await roles.rolesOf(userId(1))
    expect(http.sent).toHaveLength(QUEUE_MAX + 1)
    await roles.rolesOf(userId(0))
    expect(http.sent).toHaveLength(QUEUE_MAX + 2)
  })
})

describe('Discord roles, secret', () => {
  it('never writes the token, in any line, errors included', async () => {
    const answers: readonly Answer[] = [
      reply(401, { message: `401: Unauthorized ${FAKE_TOKEN}` }),
      reply(403, { message: `Missing Access ${FAKE_TOKEN}` }, { 'retry-after': FAKE_TOKEN }),
      reply(404, FAKE_TOKEN),
      reply(429, { message: `Rate limited ${FAKE_TOKEN}`, retry_after: FAKE_TOKEN }, { 'retry-after': FAKE_TOKEN }),
      reply(500, FAKE_TOKEN),
      reply(200, { roles: [FAKE_TOKEN] }),
      null,
      new Error(`Invalid character in header content ["Authorization"]: Bot ${FAKE_TOKEN}`),
    ]
    for (const answer of answers) {
      clock.advance(MINUTE)
      http.next = answer
      expect(await roles.rolesOf(USER)).toBeNull()
    }
    expect(lines.length).toBeGreaterThanOrEqual(answers.length - ANSWERS_WITHOUT_LINE)
    expect(lines.filter((line) => line.includes(FAKE_TOKEN) || line.includes('FAKE-test-token'))).toEqual([])
  })
})

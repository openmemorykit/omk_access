import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import english from '../../locales/en.json'
import { CONNECTING_LEVEL_WAIT_MS } from '../../src/server/application/connecting-level-lookup'
import { Convar } from '../../src/server/infrastructure/config'
import { DiscordConvar } from '../../src/server/infrastructure/discord-config'
import { SECOND_DONE_LINE } from '../../src/server/infrastructure/one-shot-deferral'
import { FrameworkConvar } from '../../src/server/infrastructure/framework-config'
import { createGroupDatabase, installEsxExports, NEVER, type FakeGroupDatabase } from '../support/fake-esx'
import { nextTurn, type FakeFivemDeferrals } from '../support/fake-fivem-connection'
import { httpReply, NEVER_ANSWERS } from '../support/fake-http'
import { createServerWorld, type ServerWorld } from '../support/server-world'

const FAKE_TOKEN = 'FAKE-test-token.not_a_real.discord-bot-token'
const FAKE_GUILD = '123456789012345678'
const DISCORD_USER = '111111111111111111'
const STAFF_ROLE = '222222222222222222'
const VIP_ROLE = '333333333333333333'
const SEATED = `license:${'11aa'.repeat(10)}`
const GROUPED = `license:${'33cc'.repeat(10)}`
const DISCORD_IDENTIFIER = `discord:${DISCORD_USER}`

let world: ServerWorld
let database: FakeGroupDatabase

beforeEach(() => {
  world = createServerWorld()
  installEsxExports()
  database = createGroupDatabase()
  world.sql.query = (statement) => database.query(statement)
  world.http.answer = () => Promise.resolve(httpReply(200, { roles: [STAFF_ROLE] }))
})

afterEach(() => world.restore())

function useDiscord(): void {
  world.convars.set(DiscordConvar.Guild, FAKE_GUILD)
  world.convars.set(DiscordConvar.Token, FAKE_TOKEN)
  world.convars.set(DiscordConvar.RoleLevels, `${STAFF_ROLE}:staff ${VIP_ROLE}:vip`)
}

function useEsxWithVipGroup(): void {
  world.convars.set(FrameworkConvar.Framework, 'esx')
  world.convars.set(FrameworkConvar.GroupLevels, 'vip:vip')
  database.answer = [{ group: 'vip' }]
}

async function startQueueWithOneSeat(): Promise<void> {
  world.convars.set('omk_access_priorities', 'staff:100 vip:50')
  world.convars.set('omk_access_queue_slots', '1')
  world.convars.set(Convar.QueueCard, 'off')
  await world.compose()
  world.console('queue on')
  await world.connect(1, [SEATED])
  world.join(1, 1001)
  database.statements.length = 0
  world.http.sent.length = 0
}

function lastUpdate(deferrals: FakeFivemDeferrals): unknown {
  return deferrals.updates().at(-1)?.args[0]
}

function positionLine(level: string): string {
  return `Priority: ${level}.`
}

describe('queue level from Discord roles and framework groups', () => {
  it('places a player of the vip group holding the staff role with the level staff', async () => {
    useEsxWithVipGroup()
    useDiscord()
    await startQueueWithOneSeat()
    const waiting = await world.connect(2, [GROUPED, DISCORD_IDENTIFIER])
    expect(lastUpdate(waiting)).toContain(positionLine('staff'))
    expect(database.statements).toHaveLength(1)
    expect(world.http.sent.map((request) => request.url)).toEqual([`https://discord.com/api/v10/guilds/${FAKE_GUILD}/members/${DISCORD_USER}`])
  })

  it('places the player with the level of the group alone while Discord is down', async () => {
    useEsxWithVipGroup()
    useDiscord()
    world.http.answer = () => Promise.resolve(null)
    await startQueueWithOneSeat()
    const waiting = await world.connect(2, [GROUPED, DISCORD_IDENTIFIER])
    expect(lastUpdate(waiting)).toContain(positionLine('vip'))
    expect(waiting.dones()).toEqual([])
    expect(world.printed.filter((line) => line.startsWith('Could not read the Discord roles'))).toHaveLength(1)
  })

  it('starts the group lookup and the Discord lookup together', async () => {
    useEsxWithVipGroup()
    useDiscord()
    database.answer = NEVER
    world.http.answer = NEVER_ANSWERS
    await startQueueWithOneSeat()
    database.answer = NEVER
    await world.connect(2, [GROUPED, DISCORD_IDENTIFIER])
    expect(database.statements).toHaveLength(1)
    expect(world.http.sent).toHaveLength(1)
  })

  it(`places the player without a level after ${CONNECTING_LEVEL_WAIT_MS} ms when Discord never answers`, async () => {
    useDiscord()
    world.http.answer = NEVER_ANSWERS
    await startQueueWithOneSeat()
    const waiting = await world.connect(2, [GROUPED, DISCORD_IDENTIFIER])
    expect(waiting.updates()).toHaveLength(1)
    world.timer.advance(CONNECTING_LEVEL_WAIT_MS - 1)
    await nextTurn()
    expect(waiting.updates()).toHaveLength(1)
    world.timer.advance(1)
    await nextTurn()
    expect(lastUpdate(waiting)).toContain(positionLine(english['queue.level.none']))
  })

  it('gives the Discord level with omk_access_framework none', async () => {
    useDiscord()
    await startQueueWithOneSeat()
    expect(lastUpdate(await world.connect(2, [GROUPED, DISCORD_IDENTIFIER]))).toContain(positionLine('staff'))
  })

  it('never calls Discord when a Discord convar is missing', async () => {
    useDiscord()
    world.convars.delete(DiscordConvar.Token)
    await startQueueWithOneSeat()
    expect(lastUpdate(await world.connect(2, [GROUPED, DISCORD_IDENTIFIER]))).toContain(positionLine(english['queue.level.none']))
    expect(world.http.sent).toEqual([])
  })

  it('never calls Discord while the queue is off', async () => {
    useDiscord()
    await startQueueWithOneSeat()
    world.console('queue off')
    const placed = await world.connect(2, [GROUPED, DISCORD_IDENTIFIER])
    expect(placed.dones()).toHaveLength(1)
    expect(world.http.sent).toEqual([])
  })

  it('never calls Discord for a player refused by the whitelist', async () => {
    useDiscord()
    await startQueueWithOneSeat()
    world.console('whitelist on')
    await world.connect(2, [GROUPED, DISCORD_IDENTIFIER])
    expect(world.http.sent).toEqual([])
  })

  it('never calls Discord for a player without a discord identifier', async () => {
    useDiscord()
    await startQueueWithOneSeat()
    await world.connect(2, [GROUPED])
    expect(world.http.sent).toEqual([])
  })
})

describe('resource stop during the level wait', () => {
  it('sends the stop text to a player still waiting for his level, and never places him afterwards', async () => {
    useDiscord()
    world.http.answer = NEVER_ANSWERS
    await startQueueWithOneSeat()
    const waiting = await world.connect(2, [GROUPED, DISCORD_IDENTIFIER])
    world.events.emit('onResourceStop', 'omk_access')
    expect(waiting.dones().map((call) => call.args)).toEqual([[english['queue.restarted']]])
    world.timer.advance(CONNECTING_LEVEL_WAIT_MS)
    await nextTurn()
    expect(waiting.dones()).toHaveLength(1)
    expect(world.printed).not.toContain(SECOND_DONE_LINE)
  })
})

describe('Discord secret', () => {
  it('writes neither the token nor the server ID in any line, status included, even when Discord refuses the token', async () => {
    useDiscord()
    world.convars.set(DiscordConvar.RoleLevels, `${STAFF_ROLE}:staff ${VIP_ROLE}:unknown not-a-pair`)
    world.http.answer = () => Promise.resolve(httpReply(401, { message: '401: Unauthorized', code: 0 }))
    await startQueueWithOneSeat()
    const waiting = await world.connect(2, [GROUPED, DISCORD_IDENTIFIER])
    const status = world.console('status')
    expect(status).toContain('Discord: on (1 roles mapped).')
    const everything = [...world.printed, ...world.consoleLines, ...status, JSON.stringify(waiting.updates()), JSON.stringify(world.sentToClients)]
    expect(world.printed.some((line) => line.startsWith('Discord refused the bot token'))).toBe(true)
    expect(everything.filter((line) => line.includes(FAKE_TOKEN) || line.includes(FAKE_GUILD))).toEqual([])
  })
})

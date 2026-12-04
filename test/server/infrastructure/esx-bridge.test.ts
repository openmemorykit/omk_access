import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FrameworkBridge } from '../../../src/server/application/ports'
import { createEsxBridge, EsxIdentifierForm, FRAMEWORK_LOOKUP_TIMEOUT_MS, type EsxSettings } from '../../../src/server/infrastructure/esx-bridge'
import { createFakeTimer, type FakeTimer } from '../../support/fake-timer'
import { createGroupDatabase, ESX_LICENCE, ESX_LICENSE_IDENTIFIER, installEsxExports, NEVER, sqlClientOf, type FakeEsx, type FakeGroupDatabase } from '../../support/fake-esx'
import { nextTurn } from '../../support/fake-fivem-connection'
import { DISCORD_IDENTIFIER } from '../../support/fake-ports'

const PLAYER_SOURCE = 7
const SELECT_ONE = 'SELECT `group` FROM `users` WHERE `identifier` = ?'
const WEIGHTS: ReadonlyMap<string, number> = new Map([['mod', 100], ['vip', 50]])

let esx: FakeEsx
let database: FakeGroupDatabase
let timer: FakeTimer
let failures: unknown[]
let groupReadFailures: unknown[]
let settings: { form: EsxIdentifierForm, slots: number }
let bridge: FrameworkBridge

function strongest(groups: readonly string[]): string | null {
  return [...groups].sort((left, right) => (WEIGHTS.get(right) ?? 0) - (WEIGHTS.get(left) ?? 0))[0] ?? null
}

beforeEach(() => {
  esx = installEsxExports()
  database = createGroupDatabase()
  timer = createFakeTimer()
  failures = []
  groupReadFailures = []
  settings = { form: EsxIdentifierForm.License, slots: 4 }
  const esxSettings: EsxSettings = { identifierForm: () => settings.form, characterSlots: () => settings.slots, strongestGroup: strongest }
  bridge = createEsxBridge({ sql: sqlClientOf(database), timer, settings: esxSettings, log: { lookupFailed: (error) => { failures.push(error) }, groupReadFailed: (error) => { groupReadFailures.push(error) } } })
})

afterEach(() => { vi.unstubAllGlobals() })

describe('the ESX bridge: group of a player in game', () => {
  it('asks es_extended for the getGroup method of the player, at every call', () => {
    esx.groups.set(PLAYER_SOURCE, 'admin')
    expect(bridge.groupOf(PLAYER_SOURCE)).toBe('admin')
    esx.groups.set(PLAYER_SOURCE, 'user')
    expect(bridge.groupOf(PLAYER_SOURCE)).toBe('user')
    expect(esx.calls).toEqual([[PLAYER_SOURCE, 'getGroup'], [PLAYER_SOURCE, 'getGroup']])
  })

  it('gives null for a player that is not loaded yet, without reporting a failure', () => {
    expect(bridge.groupOf(PLAYER_SOURCE)).toBeNull()
    expect(groupReadFailures).toEqual([])
  })

  it('gives null and reports the failure when the export throws (t9 Minor 3)', () => {
    const failure = new Error('No such export RunStaticPlayerMethod in resource es_extended')
    esx.failure = failure
    expect(bridge.groupOf(PLAYER_SOURCE)).toBeNull()
    expect(groupReadFailures).toEqual([failure])
  })

  it('gives null and reports the failure when es_extended is missing (t9 Minor 3)', () => {
    vi.stubGlobal('exports', {})
    expect(bridge.groupOf(PLAYER_SOURCE)).toBeNull()
    expect(groupReadFailures).toHaveLength(1)
  })

  it.each([['a number', 1], ['a capital', 'Admin'], ['an object', { group: 'admin' }], ['a long name', 'a'.repeat(33)]])('gives null for %s', (_label, value) => {
    esx.groups.set(PLAYER_SOURCE, value)
    expect(bridge.groupOf(PLAYER_SOURCE)).toBeNull()
  })
})

describe('the ESX bridge: group of a connecting player', () => {
  it('reads the license form: the licence without its prefix, always as a parameter', async () => {
    database.answer = [{ group: 'vip' }]
    expect(await bridge.groupOfConnecting([DISCORD_IDENTIFIER, ESX_LICENSE_IDENTIFIER])).toBe('vip')
    expect(database.statements).toEqual([{ sql: SELECT_ONE, parameters: [ESX_LICENCE] }])
  })

  it('reads the char form with one query over every character slot, and keeps the strongest group', async () => {
    settings.form = EsxIdentifierForm.Char
    database.answer = [{ group: 'vip' }, { group: 'user' }, { group: 'mod' }]
    expect(await bridge.groupOfConnecting([ESX_LICENSE_IDENTIFIER])).toBe('mod')
    expect(database.statements).toEqual([{
      sql: 'SELECT `group` FROM `users` WHERE `identifier` IN (?, ?, ?, ?)',
      parameters: [1, 2, 3, 4].map((slot) => `char${slot}:${ESX_LICENCE}`),
    }])
  })

  it('follows the number of character slots', async () => {
    settings.form = EsxIdentifierForm.Char
    settings.slots = 1
    await bridge.groupOfConnecting([ESX_LICENSE_IDENTIFIER])
    expect(database.statements).toEqual([{ sql: 'SELECT `group` FROM `users` WHERE `identifier` IN (?)', parameters: [`char1:${ESX_LICENCE}`] }])
  })

  it('passes a licence holding % or _ as a parameter, never in the text of the query', async () => {
    const hostile = 'abc%_def'
    await bridge.groupOfConnecting([`license:${hostile}`])
    const [statement] = database.statements
    expect(statement?.parameters).toEqual([hostile])
    expect(statement?.sql).toBe(SELECT_ONE)
    expect(statement?.sql).not.toMatch(/LIKE|%|abc/i)
  })

  it('asks nothing without a licence', async () => {
    expect(await bridge.groupOfConnecting([DISCORD_IDENTIFIER, 'license:'])).toBeNull()
    expect(await bridge.groupOfConnecting([DISCORD_IDENTIFIER])).toBeNull()
    expect(database.statements).toEqual([])
  })

  it('gives null, without a line, when the row is missing', async () => {
    expect(await bridge.groupOfConnecting([ESX_LICENSE_IDENTIFIER])).toBeNull()
    expect(failures).toEqual([])
  })

  it('gives null for a NULL or invalid group', async () => {
    database.answer = [{ group: null }, { group: 'Bad Group' }, {}]
    expect(await bridge.groupOfConnecting([ESX_LICENSE_IDENTIFIER])).toBeNull()
  })

  it('gives null and writes a line when the query fails', async () => {
    database.answer = new Error('Table users does not exist')
    expect(await bridge.groupOfConnecting([ESX_LICENSE_IDENTIFIER])).toBeNull()
    expect(failures).toHaveLength(1)
  })

  it('gives null and writes a line when the query takes longer than 2 s, and ignores the late answer', async () => {
    database.answer = NEVER
    let group: string | null | undefined
    void bridge.groupOfConnecting([ESX_LICENSE_IDENTIFIER]).then((found) => { group = found })
    await Promise.resolve()
    timer.advance(FRAMEWORK_LOOKUP_TIMEOUT_MS - 1)
    await Promise.resolve()
    expect(group).toBeUndefined()
    timer.advance(1)
    await nextTurn()
    expect(FRAMEWORK_LOOKUP_TIMEOUT_MS).toBe(2000)
    expect(group).toBeNull()
    expect(failures).toHaveLength(1)
    database.answerLate([{ group: 'vip' }])
    await nextTurn()
    expect(group).toBeNull()
    expect(failures).toHaveLength(1)
  })

  it('gives null and writes a line when the database client throws at once', async () => {
    const throwing = { ...sqlClientOf(database), query: () => { throw new Error('oxmysql export missing') } }
    const esxSettings: EsxSettings = { identifierForm: () => EsxIdentifierForm.License, characterSlots: () => 1, strongestGroup: strongest }
    const broken = createEsxBridge({ sql: throwing, timer, settings: esxSettings, log: { lookupFailed: (error) => { failures.push(error) }, groupReadFailed: () => undefined } })
    expect(await broken.groupOfConnecting([ESX_LICENSE_IDENTIFIER])).toBeNull()
    expect(failures).toHaveLength(1)
    expect(timer.pending()).toBe(0)
  })

  it('cancels its delay once the database answered', async () => {
    database.answer = [{ group: 'vip' }]
    await bridge.groupOfConnecting([ESX_LICENSE_IDENTIFIER])
    expect(timer.pending()).toBe(0)
  })
})

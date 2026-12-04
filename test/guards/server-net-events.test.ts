import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { AccessEvent } from '../../src/shared/access-events'
import { readSource } from '../support/read-source'

const SERVER_SOURCES = 'src/server/'
const TYPESCRIPT_FILE = /\.ts$/
const NET_REGISTRATION = /\b(?:onNet|RegisterNetEvent|addNetEventHandler|addNetEventListener)(?:<[^>]*>)?\(\s*([^,)]*)/g
const STRING_LITERAL = /^(['"`])([^'"`]*)\1$/
const SERVER_ONLY_EVENTS: readonly string[] = ['playerDropped', 'playerJoining', 'playerConnecting', 'onResourceStop']
const FRAMEWORK_EVENT_PREFIX = 'esx:'
const UNCHECKABLE = 'a name that is not a string literal'

function isServerOnly(name: string): boolean {
  return SERVER_ONLY_EVENTS.includes(name) || name.startsWith(FRAMEWORK_EVENT_PREFIX)
}

function forbiddenNamesIn(vocabulary: Readonly<Record<string, string>>): string[] {
  return Object.values(vocabulary).filter(isServerOnly)
}

function forgeableRegistrationsIn(text: string): string[] {
  return [...text.matchAll(NET_REGISTRATION)].flatMap((match) => {
    const argument = (match[1] ?? '').trim()
    const name = STRING_LITERAL.exec(argument)?.[2]
    if (name === undefined) return [`${argument}: ${UNCHECKABLE}`]
    return isServerOnly(name) ? [name] : []
  })
}

function serverSourceFiles(): string[] {
  const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url))
  return readdirSync(join(repositoryRoot, SERVER_SOURCES), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && TYPESCRIPT_FILE.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name).slice(repositoryRoot.length))
}

describe('server net events (n1)', () => {
  it('finds the server sources to read', () => {
    expect(serverSourceFiles()).toContain('src/server/infrastructure/admin-status-signal.ts')
  })

  it('never makes a FiveM server event or an ESX event net-safe in src/server', () => {
    const forgeable = serverSourceFiles().flatMap((file) => forgeableRegistrationsIn(readSource(file)).map((name) => `${file}: ${name}`))
    expect(forgeable).toEqual([])
  })

  it('never gives a server event or an ESX event name to an event the client may send (onFromClient)', () => {
    expect(forbiddenNamesIn(AccessEvent)).toEqual([])
  })

  it.each([
    { playerDropped: 'playerDropped' },
    { Request: 'esx:setGroup' },
    { Request: 'onResourceStop', Response: 'omk_access:response' },
  ])('flags the forbidden names of the vocabulary %j', (vocabulary) => {
    expect(forbiddenNamesIn(vocabulary)).toHaveLength(1)
  })

  it.each([
    ["onNet('playerDropped', () => undefined)", ['playerDropped']],
    ['RegisterNetEvent("playerJoining")', ['playerJoining']],
    ['onNet(`playerConnecting`, handler)', ['playerConnecting']],
    ["onNet( 'onResourceStop' , handler)", ['onResourceStop']],
    ["onNet('esx:setGroup', handler)", ['esx:setGroup']],
    ["addNetEventHandler('playerDropped', handler)", ['playerDropped']],
    ["addNetEventListener('esx:setGroup', handler)", ['esx:setGroup']],
    ["onNet<Payload>('playerJoining', handler)", ['playerJoining']],
    ['onNet(FivemEvent.PlayerDropped, handler)', [`FivemEvent.PlayerDropped: ${UNCHECKABLE}`]],
  ])('flags %s', (text, expected) => {
    expect(forgeableRegistrationsIn(text)).toEqual(expected)
  })

  it.each([
    "on('playerDropped', handler)",
    "on('esx:setGroup', handler)",
    "onNet('omk_access:request', handler)",
  ])('lets %s pass', (text) => {
    expect(forgeableRegistrationsIn(text)).toEqual([])
  })
})

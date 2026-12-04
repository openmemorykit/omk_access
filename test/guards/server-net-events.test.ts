import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readSource } from '../support/read-source'

const SERVER_SOURCES = 'src/server/'
const TYPESCRIPT_FILE = /\.ts$/
const NET_REGISTRATION = /\b(?:onNet|RegisterNetEvent)\(\s*([^,)]*)/g
const STRING_LITERAL = /^(['"`])([^'"`]*)\1$/
const SERVER_ONLY_EVENTS: readonly string[] = ['playerDropped', 'playerJoining', 'playerConnecting', 'onResourceStop']
const FRAMEWORK_EVENT_PREFIX = 'esx:'
const UNCHECKABLE = 'a name that is not a string literal'

function isServerOnly(name: string): boolean {
  return SERVER_ONLY_EVENTS.includes(name) || name.startsWith(FRAMEWORK_EVENT_PREFIX)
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

  it.each([
    ["onNet('playerDropped', () => undefined)", ['playerDropped']],
    ['RegisterNetEvent("playerJoining")', ['playerJoining']],
    ['onNet(`playerConnecting`, handler)', ['playerConnecting']],
    ["onNet( 'onResourceStop' , handler)", ['onResourceStop']],
    ["onNet('esx:setGroup', handler)", ['esx:setGroup']],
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

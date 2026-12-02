import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { AccessAce } from '../src/server/infrastructure/access-control'
import { Convar } from '../src/server/infrastructure/config'
import { ADMIN_PERMISSION, COMMAND_NAME, CONSOLE_SUBCOMMANDS } from '../src/server/infrastructure/console-command'
import { ENTRY_LABEL_MAX_LENGTH, MAX_RECORDS, PRIORITY_LEVELS_MAX, PRIORITY_WEIGHT_MAX, PRIORITY_WEIGHT_MIN, QUEUE_MAX, QUEUE_SLOTS_MAX, RECONNECT_GRACE_DEFAULT_MS, RECONNECT_GRACE_MAX_MS } from '../src/shared/limits'
import { readSource } from './support/read-source'

const FRENCH_TITLE = '# omk_access (français)'
const ENGLISH_TITLE = '# omk_access\n'
const NAME_PATTERN = /omk_access[._][a-z_]+/g
const CODE_BLOCK = /^```(\w*)\n([\s\S]*?)^```$/gm
const SECOND_LEVEL_HEADING = /^## /gm
const URL_HOST = /https?:\/\/([^/\s)`'"]+)/g
const IPV4_ADDRESS = /\b\d{1,3}(?:\.\d{1,3}){3}\b/
const PRIVATE_REPOSITORY = /omk-[a-z-]*-build/
const HOME_PATH = '/home/'
const PUBLIC_HOST = 'github.com'
const MILLISECONDS_PER_SECOND = 1000
const DOCKER_PREFIX = 'docker run --rm --user $(id -u):$(id -g) -v "$PWD":/app -w /app -e HOME=/tmp node:22 sh -c'
const DOCKER_CHECK = `${DOCKER_PREFIX} 'npx -y npm@11.21.3 ci && npm run check'`
const DOCKER_RELEASE = `${DOCKER_PREFIX} 'npx -y npm@11.21.3 ci && npm run release'`

const readme = readSource('README.md')
const frenchStart = readme.indexOf(`\n${FRENCH_TITLE}\n`)
const parts = [
  {
    name: 'English part',
    text: readme.slice(0, frenchStart),
    levelsSentence: `up to ${PRIORITY_LEVELS_MAX} levels`,
    weightsSentence: `a weight from ${PRIORITY_WEIGHT_MIN} to ${PRIORITY_WEIGHT_MAX}`,
  },
  {
    name: 'French part',
    text: readme.slice(frenchStart),
    levelsSentence: `jusqu'à ${PRIORITY_LEVELS_MAX} niveaux`,
    weightsSentence: `un poids de ${PRIORITY_WEIGHT_MIN} à ${PRIORITY_WEIGHT_MAX}`,
  },
]
const version = (JSON.parse(readSource('package.json')) as { version: string }).version

function namesInSources(): string[] {
  const sourceFolder = fileURLToPath(new URL('../src', import.meta.url))
  return readdirSync(sourceFolder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.ts'))
    .flatMap((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8').match(NAME_PATTERN) ?? [])
}

function consoleCommands(): string[] {
  return Object.entries(CONSOLE_SUBCOMMANDS).flatMap(([subcommand, actions]) => [
    `${COMMAND_NAME} ${subcommand}`,
    ...actions.map((action) => `${COMMAND_NAME} ${subcommand} ${action}`),
  ])
}

function codeBlocksOf(text: string): string[] {
  return [...text.matchAll(CODE_BLOCK)].map((match) => `${match[1] ?? ''}\n${match[2] ?? ''}`)
}

const names = [...new Set([...Object.values(Convar), ...Object.values(AccessAce), ADMIN_PERMISSION, ...namesInSources()])].sort()
const commands = consoleCommands()

describe('the two parts of the README', () => {
  it('start at the English title and at the French title', () => {
    expect(frenchStart).toBeGreaterThan(0)
    expect(readme.startsWith(ENGLISH_TITLE)).toBe(true)
  })

  it('have the same sections, in the same number', () => {
    const [english, french] = parts.map((part) => part.text.match(SECOND_LEVEL_HEADING)?.length ?? 0)
    expect(english).toBeGreaterThan(0)
    expect(french).toBe(english)
  })

  it('have the same code blocks, in the same order', () => {
    const [english, french] = parts.map((part) => codeBlocksOf(part.text))
    expect(english?.length).toBeGreaterThan(0)
    expect(french).toEqual(english)
  })
})

describe('the names taken from the code', () => {
  it('hold every convar, every right and the commands the console registers', () => {
    expect(names).toEqual(expect.arrayContaining([...Object.values(Convar), AccessAce.Admin, AccessAce.Bypass]))
    expect(commands).toEqual(expect.arrayContaining([`${COMMAND_NAME} status`, `${COMMAND_NAME} whitelist refused`, `${COMMAND_NAME} queue list`, `${COMMAND_NAME} priority list`]))
    expect(commands.length).toBeGreaterThan(Object.keys(Convar).length)
  })
})

describe.each(parts)('$name', ({ text, levelsSentence, weightsSentence }) => {
  it('states the levels and weights bounds in their sentence, not as a lone digit (t15 M6)', () => {
    expect(text).toContain(levelsSentence)
    expect(text).toContain(weightsSentence)
  })

  it.each(names)('names %s', (name) => {
    expect(text).toContain(name)
  })

  it.each(commands)('documents the command %s', (command) => {
    expect(text).toContain(command)
  })

  it('gives the Docker commands of the check and of the release, exactly', () => {
    expect(text).toContain(DOCKER_CHECK)
    expect(text).toContain(DOCKER_RELEASE)
  })

  it('starts oxmysql, then es_extended, before omk_access in the server.cfg example (task 13)', () => {
    const startOrder = codeBlocksOf(text).map((block) => block.split('\n').filter((line) => line.startsWith('ensure ')))
    const installation = startOrder.find((lines) => lines.includes('ensure omk_access') && lines.includes('ensure es_extended'))
    expect(installation).toEqual(['ensure oxmysql', 'ensure es_extended', 'ensure omk_access', 'ensure omk_ui'])
  })

  it('says that < and > are not escaped, and no longer promises that only the button opens a link (t11 M1)', () => {
    expect(text).toMatch(/`<` (?:and|et) `>`/)
    expect(text).not.toContain('Only the button opens a link')
    expect(text).not.toContain('Seul le bouton ouvre un lien')
  })

  it('gives the version of package.json', () => {
    expect(text).toContain(version)
  })

  it.each([
    ['the size of the queue', QUEUE_MAX],
    ['the highest value of queue places', QUEUE_SLOTS_MAX],
    ['the highest weight', PRIORITY_WEIGHT_MAX],
    ['the number of records', MAX_RECORDS],
    ['the length of a label', ENTRY_LABEL_MAX_LENGTH],
    ['the default grace in seconds', RECONNECT_GRACE_DEFAULT_MS / MILLISECONDS_PER_SECOND],
    ['the highest grace in seconds', RECONNECT_GRACE_MAX_MS / MILLISECONDS_PER_SECOND],
  ])('states %s (%d)', (_label, value) => {
    expect(text).toMatch(new RegExp(`(?<![\\d.])${value}(?![\\d.])`))
  })

  it('names no private repository, no local path and no host but GitHub', () => {
    const hosts = [...text.matchAll(URL_HOST)].map((match) => match[1])
    expect(text).not.toContain(HOME_PATH)
    expect(text).not.toMatch(PRIVATE_REPOSITORY)
    expect(text).not.toMatch(IPV4_ADDRESS)
    expect(hosts.filter((host) => host !== PUBLIC_HOST)).toEqual([])
  })
})

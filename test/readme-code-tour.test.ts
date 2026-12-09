import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readSource } from './support/read-source'

const FRENCH_TITLE = '# omk_access (français)'
const SECTION_START = /^## (?:Reading the code|Lire le code)$/m
const NEXT_SECTION = /^## /m
const TS_FILE_IN_BACKQUOTES = /`([\w./-]+\.ts)`/g
const DISCORD_TOKEN_NAME = 'discord-token.cfg'
const CODE_BLOCK_WITH_LEAD = /([^\n]+)\n\n```\n([\s\S]*?)^```$/gm
const REAL_LOOKING_TOKEN = /your-bot-token/

const readme = readSource('README.md')
const frenchStart = readme.indexOf(`\n${FRENCH_TITLE}\n`)
const parts = [
  { name: 'English part', text: readme.slice(0, frenchStart), serverFileLead: 'In `server.cfg`:', tokenFileLead: 'In `discord-token.cfg`, next to `server.cfg`:' },
  { name: 'French part', text: readme.slice(frenchStart), serverFileLead: 'Dans `server.cfg` :', tokenFileLead: 'Dans `discord-token.cfg`, à côté de `server.cfg` :' },
]

function sourcePaths(): readonly string[] {
  const folder = fileURLToPath(new URL('../src', import.meta.url))
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`)
}

function codeTourOf(text: string): string {
  const start = text.search(SECTION_START)
  const rest = text.slice(start + 1)
  const end = rest.search(NEXT_SECTION)
  return end === -1 ? rest : rest.slice(0, end)
}

describe.each(parts)('$name: the code tour', ({ text }) => {
  const paths = sourcePaths()
  const cited = [...codeTourOf(text).matchAll(TS_FILE_IN_BACKQUOTES)].map((match) => match[1] ?? '')

  it('cites files', () => {
    expect(cited.length).toBeGreaterThan(20)
  })

  it.each([...new Set(cited)])('cites %s, which exists under src', (file) => {
    expect(paths.some((path) => path.endsWith(`/${file}`))).toBe(true)
  })
})

describe.each(parts)('$name: the Discord token', ({ text, serverFileLead, tokenFileLead }) => {
  const leads = [...text.matchAll(CODE_BLOCK_WITH_LEAD)].map((match) => ({ lead: match[1] ?? '', block: match[2] ?? '' }))

  it('names the file that receives each block, the token in a file of its own (t12 M2)', () => {
    expect(leads.find(({ block }) => block.includes(`exec ${DISCORD_TOKEN_NAME}`))?.lead).toBe(serverFileLead)
    expect(leads.find(({ block }) => block.includes('omk_access_discord_token'))?.lead).toBe(tokenFileLead)
  })

  it('writes the token as a placeholder, not a word that looks real (t13 M2)', () => {
    expect(text).toContain('set omk_access_discord_token "<token>"')
    expect(text).not.toMatch(REAL_LOOKING_TOKEN)
  })
})

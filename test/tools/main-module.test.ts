import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readSource } from '../support/read-source'

const TOOLS_FOLDER = 'tools'
const COMPARES_ARGUMENT = /process\.argv\[1\]\s*===/
const SELF_RUNNING = ['build', 'bundle-guard', 'export-build', 'release', 'version']

describe('tools that run from the command line', () => {
  it.each(SELF_RUNNING)('%s decides whether it is the main script with isMainModule, which follows links', (name) => {
    const source = readSource(`${TOOLS_FOLDER}/${name}.mjs`)
    expect(source).toContain('isMainModule(import.meta.url)')
    expect(source).not.toMatch(COMPARES_ARGUMENT)
  })

  it('has no tool left that compares process.argv[1] to its own path', () => {
    const offenders = readdirSync(TOOLS_FOLDER).filter((name) => name.endsWith('.mjs') && COMPARES_ARGUMENT.test(readSource(`${TOOLS_FOLDER}/${name}`)))
    expect(offenders).toEqual([])
  })
})

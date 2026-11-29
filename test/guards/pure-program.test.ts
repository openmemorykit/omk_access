import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PURE_PROGRAM = join(ROOT, 'tsconfig.pure.json')
const NAME_NOT_FOUND = 'TS2304'
const SCRATCH = mkdtempSync(join(tmpdir(), 'omk-access-pure-'))
const TYPECHECK_TIMEOUT_MS = 60_000

afterAll(() => {
  rmSync(SCRATCH, { recursive: true, force: true })
})

function typecheckInPureProgram(name: string, source: string): { status: number | null, output: string } {
  const folder = join(SCRATCH, name)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'example.ts'), source)
  const config = join(folder, 'tsconfig.json')
  writeFileSync(config, JSON.stringify({ extends: PURE_PROGRAM, include: ['example.ts'] }))
  const run = spawnSync('npx', ['tsc', '--noEmit', '-p', config], { cwd: ROOT, encoding: 'utf8' })
  return { status: run.status, output: `${run.stdout}${run.stderr}` }
}

describe('pure program', () => {
  it('holds shared, domain and application of both sides, with no ambient types and ES2020 only', () => {
    const program = JSON.parse(readFileSync(PURE_PROGRAM, 'utf8')) as { include: string[], compilerOptions: { types: string[], lib: string[] } }
    expect(program.include).toEqual(['src/shared', 'src/server/domain', 'src/server/application', 'src/client/domain', 'src/client/application'])
    expect(program.compilerOptions.types).toEqual([])
    expect(program.compilerOptions.lib).toEqual(['ES2020'])
  })

  it('refuses a global native used from a domain file', () => {
    const result = typecheckInPureProgram('native', "export const name = GetPlayerName('1')\n")
    expect(result.status).not.toBe(0)
    expect(result.output).toContain(NAME_NOT_FOUND)
  }, TYPECHECK_TIMEOUT_MS)

  it('accepts a pure domain file', () => {
    const result = typecheckInPureProgram('pure', 'export const double = (value: number): number => value * 2\n')
    expect(result.output).toBe('')
    expect(result.status).toBe(0)
  }, TYPECHECK_TIMEOUT_MS)
})

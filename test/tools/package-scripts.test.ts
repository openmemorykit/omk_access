import { describe, expect, it } from 'vitest'
import { readSource } from '../support/read-source'

const scripts = (JSON.parse(readSource('package.json')) as { scripts: Record<string, string> }).scripts
const CHECK_STEPS = ['npm run lint', 'npm run typecheck', 'npm test', 'npm run build', 'node tools/bundle-guard.mjs omk_access/dist', 'node tools/version.mjs']

describe('package scripts', () => {
  it('runs every step of the check, in this order', () => {
    const positions = CHECK_STEPS.map((step) => (scripts['check'] ?? '').indexOf(step))
    expect(positions.every((position) => position >= 0)).toBe(true)
    expect([...positions].sort((left, right) => left - right)).toEqual(positions)
  })

  it('releases only after the check', () => {
    expect(scripts['release']).toMatch(/^npm run check && /)
  })

  it('takes the destination of export-build as an argument', () => {
    expect(scripts['export-build']).toBe('node tools/export-build.mjs')
  })

  it('runs the tests with their coverage', () => {
    expect(scripts['test']).toBe('vitest run --coverage')
  })
})

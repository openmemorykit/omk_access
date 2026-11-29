import { describe, expect, it } from 'vitest'
import { CLOCK_FILE } from '../../eslint.layers.mjs'
import { RESTRICTED_GLOBALS, RESTRICTED_PROPERTIES, rulesBrokenBy } from './lint-fixture'

const READ_CLOCK = 'export const stamp = Date.now()\n'

describe('clock guard', () => {
  it('names clock.ts of the server infrastructure as the only clock file', () => {
    expect(CLOCK_FILE).toBe('src/server/infrastructure/clock.ts')
  })

  it.each([
    'src/server/domain/example.ts',
    'src/server/application/example.ts',
    'src/server/application/queue/example.ts',
    'src/server/infrastructure/ticker.ts',
    'src/server/main.ts',
    'src/client/infrastructure/example.ts',
    'src/client/main.ts',
    'src/shared/example.ts',
    'test/example.test.ts',
  ])('refuses Date.now in %s', async (path) => {
    expect(await rulesBrokenBy(path, READ_CLOCK)).toContain(RESTRICTED_PROPERTIES)
  })

  it('allows Date.now in clock.ts only', async () => {
    expect(await rulesBrokenBy(CLOCK_FILE, READ_CLOCK)).not.toContain(RESTRICTED_PROPERTIES)
  })

  it('refuses performance.now everywhere, clock.ts included', async () => {
    const code = 'export const stamp = performance.now()\n'
    expect(await rulesBrokenBy(CLOCK_FILE, code)).toContain(RESTRICTED_PROPERTIES)
    expect(await rulesBrokenBy('src/client/domain/example.ts', code)).toContain(RESTRICTED_PROPERTIES)
  })
})

describe('browser globals guard', () => {
  const code = 'export const copy = structuredClone({})\n'

  it('refuses structuredClone outside infrastructure and main', async () => {
    expect(await rulesBrokenBy('src/client/domain/example.ts', code)).toContain(RESTRICTED_GLOBALS)
    expect(await rulesBrokenBy('src/shared/example.ts', code)).toContain(RESTRICTED_GLOBALS)
  })

  it('leaves infrastructure and main alone', async () => {
    expect(await rulesBrokenBy('src/client/infrastructure/example.ts', code)).not.toContain(RESTRICTED_GLOBALS)
    expect(await rulesBrokenBy('src/server/main.ts', code)).not.toContain(RESTRICTED_GLOBALS)
  })
})

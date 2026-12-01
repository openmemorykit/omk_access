import { describe, expect, it } from 'vitest'
import { layerConfigs } from '../../eslint.layers.mjs'

const LINT_CONFIG_PATH = '../../eslint.config.js'

async function lintConfig(): Promise<unknown> {
  const loaded: unknown = await import(LINT_CONFIG_PATH)
  return (loaded as { readonly default: unknown }).default
}

describe('lint wiring (t1 M7)', () => {
  it('runs every layer rule of eslint.layers.mjs in npm run lint', async () => {
    const wired = await lintConfig()
    expect(Array.isArray(wired)).toBe(true)
    layerConfigs.forEach((layer) => { expect(wired).toContain(layer) })
  })
})

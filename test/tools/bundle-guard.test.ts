import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bundleProblems, CLIENT_BUNDLE_MIN_CHARS } from '../../tools/bundle-guard.mjs'

const REAL_CODE = `/*${'x'.repeat(CLIENT_BUNDLE_MIN_CHARS)}*/`
const VALIBOT = 'var schema={"~standard":1};'
const wrapped = (body: string): string => `"use strict";(()=>{${body}${VALIBOT}${REAL_CODE}})();`

describe('tools/bundle-guard: one script of dist', () => {
  it('finds nothing wrong with a wrapped script that holds real code', () => {
    expect(bundleProblems(wrapped('console.log(1);'), 'client')).toEqual([])
    expect(bundleProblems('"use strict";(()=>{console.log(1)})();', 'server')).toEqual([])
  })

  it('refuses a script that is not wrapped in a function', () => {
    expect(bundleProblems(`var leaked=1;${REAL_CODE}`, 'client')).toContain('not wrapped in a function')
  })

  it.each(['client', 'server'])('refuses module syntax in the %s script', (side) => {
    expect(bundleProblems(`${wrapped('')}\nimport{a}from"b";`, side)).toContain('module syntax')
    expect(bundleProblems(`${wrapped('')}\nexport{a};`, side)).toContain('module syntax')
  })

  it.each(['client', 'server'])('refuses a @citizenfx package in the %s script', (side) => {
    expect(bundleProblems(wrapped('"@citizenfx/client";'), side)).toContain('@citizenfx package')
  })

  it.each(['client', 'server'])('refuses TextEncoder and TextDecoder in the %s script', (side) => {
    expect(bundleProblems(wrapped('new TextEncoder();'), side)).toContain('TextEncoder or TextDecoder')
    expect(bundleProblems(wrapped('new TextDecoder();'), side)).toContain('TextEncoder or TextDecoder')
    expect(bundleProblems(wrapped('var MyTextEncoderLike=1;'), side)).not.toContain('TextEncoder or TextDecoder')
  })

  it('refuses require() and the commonjs wrapper in the client only', () => {
    expect(bundleProblems(wrapped('require("x");'), 'client')).toContain('require()')
    expect(bundleProblems(wrapped('var a=__commonJS({});'), 'client')).toContain('commonjs wrapper')
    expect(bundleProblems('"use strict";(()=>{require("x");__commonJS({})})();', 'server')).toEqual([])
  })

  it('refuses module.exports in the server only', () => {
    expect(bundleProblems('"use strict";(()=>{module.exports=1})();', 'server')).toContain('module.exports')
    expect(bundleProblems(wrapped('module.exports=1;'), 'client')).toEqual([])
  })

  it('refuses a client script too small to hold the code it imports, but not a small server script', () => {
    expect(bundleProblems(`"use strict";(()=>{${VALIBOT}})();`, 'client')).toContain('too small to hold its imports')
    expect(bundleProblems('"use strict";(()=>{})();', 'server')).toEqual([])
  })

  it('wants a client script of the size of the real one, which holds the SDK, core and valibot (about 71 000 characters)', () => {
    expect(CLIENT_BUNDLE_MIN_CHARS).toBeGreaterThanOrEqual(50_000)
    expect(bundleProblems(`"use strict";(()=>{${VALIBOT}/*${'x'.repeat(49_000)}*/})();`, 'client')).toContain('too small to hold its imports')
  })

  it('refuses a client script that does not hold valibot', () => {
    expect(bundleProblems(`"use strict";(()=>{${REAL_CODE}})();`, 'client')).toEqual(['valibot missing'])
  })
})

function distOf(client: string, server: string): string {
  const folder = mkdtempSync(join(tmpdir(), 'omk-dist-'))
  writeFileSync(join(folder, 'client.js'), client)
  writeFileSync(join(folder, 'server.js'), server)
  return folder
}

function runGuard(folder: string): { status: number | null; stderr: string } {
  const { status, stderr } = spawnSync('node', [join(process.cwd(), 'tools/bundle-guard.mjs'), folder], { encoding: 'utf8' })
  return { status, stderr }
}

describe('tools/bundle-guard: the dist folder', () => {
  it('exits 0 on a good dist', () => {
    expect(runGuard(distOf(wrapped('1;'), wrapped('2;'))).status).toBe(0)
  })

  it('exits 1 and names the script and the problem on a bad dist', () => {
    const run = runGuard(distOf(wrapped('require("x");'), wrapped('1;')))
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('client.js')
    expect(run.stderr).toContain('require()')
  })

  it('exits 1 when a script is missing', () => {
    const folder = mkdtempSync(join(tmpdir(), 'omk-dist-'))
    writeFileSync(join(folder, 'client.js'), wrapped('1;'))
    const run = runGuard(folder)
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('server.js')
  })
})

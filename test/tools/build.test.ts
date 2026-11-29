import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bundleProblems } from '../../tools/bundle-guard.mjs'
import { buildScripts, scriptOptions } from '../../tools/build.mjs'

const CLIENT_ENTRY = 'src/client/main.ts'
const SERVER_ENTRY = 'src/server/main.ts'

function temporaryFolder(): string {
  return mkdtempSync(join(tmpdir(), 'omk-build-'))
}

function projectWith(files: Readonly<Record<string, string>>): string {
  const root = temporaryFolder()
  for (const [path, code] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), code)
  }
  return root
}

describe('tools/build: options', () => {
  const [client, server] = scriptOptions('/project', '/project/out')

  it('bundles each side as an iife for es2020, never as commonjs', () => {
    for (const options of [client, server]) {
      expect(options).toMatchObject({ bundle: true, minify: true, format: 'iife', target: 'es2020', logLevel: 'silent' })
    }
  })

  it('builds the client for a neutral platform and the server for node', () => {
    expect(client).toMatchObject({ entryPoints: [`/project/${CLIENT_ENTRY}`], outfile: '/project/out/client.js', platform: 'neutral' })
    expect(server).toMatchObject({ entryPoints: [`/project/${SERVER_ENTRY}`], outfile: '/project/out/server.js', platform: 'node' })
  })
})

describe('tools/build: the real resource', () => {
  const dist = temporaryFolder()

  it('writes a client and a server bundle that pass the bundle guard', async () => {
    await buildScripts('.', dist)
    expect(bundleProblems(readFileSync(join(dist, 'client.js'), 'utf8'), 'client')).toEqual([])
    expect(bundleProblems(readFileSync(join(dist, 'server.js'), 'utf8'), 'server')).toEqual([])
  })

  it('holds valibot and no require() or @citizenfx in the client bundle', () => {
    const client = readFileSync(join(dist, 'client.js'), 'utf8')
    expect(client).toContain('~standard')
    expect(client).not.toContain('require(')
    expect(client).not.toContain('@citizenfx')
  })

  it('wraps both bundles in a function', () => {
    for (const file of ['client.js', 'server.js']) expect(readFileSync(join(dist, file), 'utf8')).toMatch(/^(\(\(\)=>\{|"use strict";\(\(\)=>\{)/)
  })
})

describe('tools/build: a warning', () => {
  it('fails the build and names the warning', async () => {
    const root = projectWith({ [CLIENT_ENTRY]: 'console.log({ key: 1, key: 2 })', [SERVER_ENTRY]: 'console.log(1)' })
    await expect(buildScripts(root, join(root, 'out'))).rejects.toThrow(/Duplicate key/)
  })

  it('fails the build from the command line', async () => {
    const { spawnSync } = await import('node:child_process')
    const root = projectWith({ [CLIENT_ENTRY]: 'console.log({ key: 1, key: 2 })', [SERVER_ENTRY]: 'console.log(1)' })
    const run = spawnSync('node', [join(process.cwd(), 'tools/build.mjs')], { cwd: root, encoding: 'utf8' })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('Duplicate key')
  })
})

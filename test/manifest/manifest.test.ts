import { describe, expect, it } from 'vitest'
import { readSource } from '../support/read-source'

const MANIFEST = 'omk_access/fxmanifest.lua'
const DEPENDENCY_DIRECTIVES = /^\s*(dependency|dependencies)\b/m
const FILES_DIRECTIVE = /^\s*files?\b/m

function manifest(): string {
  return readSource(MANIFEST)
}

describe('omk_access/fxmanifest.lua', () => {
  it('declares no dependency, so that stopping the kit never stops the resource', () => {
    expect(manifest()).not.toMatch(DEPENDENCY_DIRECTIVES)
    expect(manifest()).not.toContain('omk_ui')
  })

  it('declares the fields of the contract', () => {
    const text = manifest()
    expect(text).toContain("fx_version 'cerulean'")
    expect(text).toContain("game 'gta5'")
    expect(text).toContain("name 'omk_access'")
    expect(text).toContain("license 'MIT'")
    expect(text).toMatch(/^version '\d+\.\d+\.\d+'$/m)
  })

  it('loads one client script and one server script from dist, and nothing else', () => {
    const text = manifest()
    expect(text).toContain("client_script 'dist/client.js'")
    expect(text).toContain("server_script 'dist/server.js'")
    expect(text.match(/_script/g)).toHaveLength(2)
    expect(text).not.toMatch(FILES_DIRECTIVE)
  })

  it('carries the version of package.json', () => {
    const declared = /^version '([^']+)'$/m.exec(manifest())?.[1]
    expect(declared).toBe((JSON.parse(readSource('package.json')) as { version: string }).version)
  })
})

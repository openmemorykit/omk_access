import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { checkVersions, manifestVersion, writeManifestVersion } from '../../tools/version.mjs'

const manifest = "fx_version 'cerulean'\nname 'omk_access'\nversion '0.1.0'\n"
const FOLDER = 'omk_access'
const script = join(process.cwd(), 'tools/version.mjs')

function workspace(manifestText: string, packageVersion: string): string {
  const root = mkdtempSync(join(tmpdir(), 'omk-version-'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ version: packageVersion }))
  mkdirSync(join(root, FOLDER))
  writeFileSync(join(root, FOLDER, 'fxmanifest.lua'), manifestText)
  return root
}

function manifestOf(root: string, folder: string): string {
  return readFileSync(join(root, folder, 'fxmanifest.lua'), 'utf8')
}

describe('tools/version', () => {
  it('reads the manifest version', () => {
    expect(manifestVersion(manifest)).toBe('0.1.0')
  })

  it('accepts matching versions', () => {
    expect(checkVersions(manifest, '{"version":"0.1.0"}', 'omk_access/fxmanifest.lua')).toBeUndefined()
  })

  it('reports a mismatch', () => {
    const problem = checkVersions(manifest, '{"version":"0.2.0"}', 'omk_access/fxmanifest.lua')
    expect(problem).toContain('0.2.0')
    expect(problem).toContain('omk_access/fxmanifest.lua')
  })

  it('reports a missing manifest version', () => {
    expect(checkVersions("name 'omk_access'\n", '{"version":"0.1.0"}', 'omk_access/fxmanifest.lua')).toContain('undefined')
  })

  it('writes the package version into the manifest and keeps the other lines', () => {
    const written = writeManifestVersion(manifest, '0.2.0')
    expect(written).toBe("fx_version 'cerulean'\nname 'omk_access'\nversion '0.2.0'\n")
    expect(checkVersions(written ?? '', '{"version":"0.2.0"}', 'omk_access/fxmanifest.lua')).toBeUndefined()
  })

  it('refuses to write into a manifest without a version line', () => {
    expect(writeManifestVersion("name 'omk_access'\n", '0.2.0')).toBeUndefined()
  })

  it('verifies when run directly, and fails on a mismatch', () => {
    const root = workspace(manifest, '0.2.0')
    const run = spawnSync('node', [script], { cwd: root, encoding: 'utf8' })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('0.2.0')
  })

  it('fails when the manifest is out of date, and names it', () => {
    const root = workspace(manifest.replace('0.1.0', '0.0.9'), '0.1.0')
    const run = spawnSync('node', [script], { cwd: root, encoding: 'utf8' })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('omk_access/fxmanifest.lua')
  })

  it('passes when the manifest carries the package version', () => {
    expect(spawnSync('node', [script], { cwd: workspace(manifest, '0.1.0') }).status).toBe(0)
  })

  it('writes the manifest then verifies when run directly with --write', () => {
    const root = workspace(manifest.replace('0.1.0', '0.0.9'), '0.2.0')
    const write = spawnSync('node', [script, '--write'], { cwd: root, encoding: 'utf8' })
    expect(write.status).toBe(0)
    expect(manifestOf(root, FOLDER)).toContain("version '0.2.0'")
    expect(spawnSync('node', [script], { cwd: root }).status).toBe(0)
  })

  it('writes nothing when the manifest has no version line', () => {
    const root = workspace("name 'omk_access'\n", '0.2.0')
    expect(spawnSync('node', [script, '--write'], { cwd: root }).status).toBe(1)
    expect(manifestOf(root, FOLDER)).toBe("name 'omk_access'\n")
  })
})

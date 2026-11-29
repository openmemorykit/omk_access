import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ACCESS, archiveName, buildArchive, isDelivered, RESOURCES } from '../../tools/release.mjs'
import { manifestFileEntries } from '../../tools/manifest-files.mjs'
import { readSource } from '../support/read-source'

const FOLDER = 'omk_access'
const DELIVERED = ['fxmanifest.lua', 'dist/client.js', 'dist/server.js']
const STRAY = ['notes.txt', 'dist/client.js.map', 'client/main.lua', 'src/main.ts', 'node_modules/valibot/index.js']
const ROOT_FILES = ['LICENSE', 'README.md']
const VERSION_LINE = "version '0.1.0'\n"

function writeIn(root: string, path: string, content: string): void {
  mkdirSync(dirname(join(root, FOLDER, path)), { recursive: true })
  writeFileSync(join(root, FOLDER, path), content)
}

function project(options: { missing?: string, manifest?: string, onDisk?: readonly string[], withoutRootFile?: string } = {}): string {
  const { missing = '', manifest = VERSION_LINE, onDisk = [], withoutRootFile = '' } = options
  const root = mkdtempSync(join(tmpdir(), 'omk-release-'))
  for (const path of DELIVERED.filter((entry) => entry !== missing)) writeIn(root, path, path === 'fxmanifest.lua' ? manifest : 'x')
  for (const path of onDisk) writeIn(root, path, 'x')
  for (const name of ROOT_FILES.filter((entry) => entry !== withoutRootFile)) writeFileSync(join(root, name), `content of ${name}`)
  writeFileSync(join(root, 'package.json'), '{"version":"0.1.0"}')
  return root
}

function names(zip: Buffer): string {
  const dir = mkdtempSync(join(tmpdir(), 'omk-release-list-'))
  writeFileSync(join(dir, 'a.zip'), zip)
  return spawnSync('unzip', ['-l', join(dir, 'a.zip')], { encoding: 'utf8' }).stdout
}

describe('tools/release: the archive', () => {
  it('lists the one resource', () => {
    expect(RESOURCES.map((resource) => resource.folder)).toEqual([FOLDER])
  })

  it('names the archive after the resource and the version', () => {
    expect(archiveName(ACCESS, '0.1.0')).toBe('omk_access-0.1.0.zip')
  })

  it('needs unzip to read the archive back', () => {
    expect(spawnSync('unzip', ['-v']).error).toBeUndefined()
  })

  it('lists the delivered folder with the licence and the README at its root', () => {
    const listing = names(buildArchive(project(), ACCESS))
    for (const name of [...DELIVERED, ...ROOT_FILES].map((path) => `${FOLDER}/${path}`)) expect(listing).toContain(name)
  })

  it.each(STRAY)('leaves %s out of the archive', (path) => {
    const root = project()
    writeIn(root, path, 'x')
    expect(names(buildArchive(root, ACCESS))).not.toContain(path)
  })

  it('does not touch the working tree to add the root files', () => {
    const root = project()
    buildArchive(root, ACCESS)
    expect(spawnSync('ls', [join(root, FOLDER)], { encoding: 'utf8' }).stdout).not.toContain('LICENSE')
  })

  it.each(ACCESS.required)('refuses a delivered folder without %s', (path) => {
    expect(() => buildArchive(project({ missing: path }), ACCESS)).toThrow(path)
  })

  it.each(ROOT_FILES)('refuses a project without %s at its root', (name) => {
    expect(() => buildArchive(project({ withoutRootFile: name }), ACCESS)).toThrow(name)
  })

  it('delivers every file the real manifest names', () => {
    const entries = manifestFileEntries(readSource(`${FOLDER}/fxmanifest.lua`))
    expect(entries.length).toBeGreaterThan(0)
    entries.forEach((entry) => expect(isDelivered(ACCESS, entry), entry).toBe(true))
  })

  it('does not declare a dependency on the kit in the delivered manifest', () => {
    expect(readSource(`${FOLDER}/fxmanifest.lua`)).not.toContain('dependency')
  })
})

describe('tools/release: the command line', () => {
  const script = join(process.cwd(), 'tools/release.mjs')

  it('writes release/omk_access-<version>.zip', () => {
    const root = project()
    const run = spawnSync('node', [script], { cwd: root, encoding: 'utf8' })
    expect(run.status).toBe(0)
    expect(names(readFileSync(join(root, 'release', 'omk_access-0.1.0.zip')))).toContain('omk_access/dist/client.js')
  })

  it('fails when a script is missing', () => {
    expect(spawnSync('node', [script], { cwd: project({ missing: 'dist/client.js' }) }).status).toBe(1)
  })
})

describe('tools/release: the files the manifest names', () => {
  it.each([
    ['shared_script', "shared_script 'lib/shared.lua'\n"],
    ['client_script', "client_script 'lib/client.lua'\n"],
    ['server_scripts', "server_scripts {\n  'lib/server.lua',\n}\n"],
    ['files', "files {\n  'web/extra.js',\n}\n"],
  ])('refuses an archive that lacks the file named by %s', (_directive, lines) => {
    expect(() => buildArchive(project({ manifest: `${VERSION_LINE}${lines}` }), ACCESS)).toThrow(/lib\/|web\/extra/)
  })

  it('refuses a file the manifest names that exists on disk but that the archive would not carry', () => {
    const manifest = `${VERSION_LINE}client_scripts { 'lib/client.js' }\n`
    expect(() => buildArchive(project({ manifest, onDisk: ['lib/client.js'] }), ACCESS)).toThrow('lib/client.js')
  })

  it('refuses a pattern of the manifest that matches a file the archive would not carry', () => {
    const manifest = `${VERSION_LINE}files { 'extras/*' }\n`
    expect(() => buildArchive(project({ manifest, onDisk: ['extras/a.txt'] }), ACCESS)).toThrow('extras/a.txt')
  })

  it('accepts a pattern that matches nothing and a manifest whose every named file is delivered', () => {
    const manifest = `${VERSION_LINE}client_script 'dist/client.js'\nfiles { 'locales/*.json' }\n`
    expect(() => buildArchive(project({ manifest }), ACCESS)).not.toThrow()
  })

  it('ignores a file of another resource and a directive that is commented out', () => {
    const manifest = `${VERSION_LINE}-- client_script 'ghost.lua'\nclient_script '@other_resource/lib.lua'\n`
    expect(() => buildArchive(project({ manifest }), ACCESS)).not.toThrow()
  })
})

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { exportBuild } from '../../tools/export-build.mjs'
import { readSource } from '../support/read-source'

const FOLDER = 'omk_access'
const delivered = ['fxmanifest.lua', 'dist/client.js', 'dist/server.js', 'LICENSE', 'README.md']
const ROOT_FILES = ['LICENSE', 'README.md']
const stray = ['node_modules/valibot/index.js', 'src/main.ts', 'dist/client.js.map', 'notes.txt']
const PRIVATE_BUILD_REPOSITORY_NAME = /omk-[a-z-]+-build/
const HOME_FOLDER = ['', 'home', ''].join('/')

function project(missing = ''): string {
  const root = mkdtempSync(join(tmpdir(), 'omk-export-source-'))
  for (const path of delivered.filter((entry) => entry !== missing && !ROOT_FILES.includes(entry))) {
    mkdirSync(dirname(join(root, FOLDER, path)), { recursive: true })
    writeFileSync(join(root, FOLDER, path), `content of ${path}`)
  }
  for (const name of ROOT_FILES.filter((entry) => entry !== missing)) writeFileSync(join(root, name), name === 'LICENSE' ? 'MIT licence' : `content of ${name}`)
  return root
}

function listing(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .sort()
}

function destination(): string {
  return mkdtempSync(join(tmpdir(), 'omk-export-destination-'))
}

describe('tools/export-build: the resource', () => {
  it('copies the delivered folder into <destination>/omk_access with the licence and the README', () => {
    const target = destination()
    exportBuild(project(), target)
    expect(listing(join(target, FOLDER))).toEqual([...delivered].sort())
  })

  it('keeps the content of every file', () => {
    const target = destination()
    exportBuild(project(), target)
    expect(readFileSync(join(target, FOLDER, 'dist/client.js'), 'utf8')).toBe('content of dist/client.js')
    expect(readFileSync(join(target, FOLDER, 'LICENSE'), 'utf8')).toBe('MIT licence')
  })

  it.each(stray)('leaves %s out of the export', (path) => {
    const root = project()
    mkdirSync(dirname(join(root, FOLDER, path)), { recursive: true })
    writeFileSync(join(root, FOLDER, path), 'x')
    const target = destination()
    exportBuild(root, target)
    expect(listing(join(target, FOLDER))).not.toContain(path)
  })

  it('returns the exported paths under their folder', () => {
    expect(exportBuild(project(), destination())).toEqual([...delivered].sort().map((path) => `${FOLDER}/${path}`))
  })

  it('writes nothing else in the destination', () => {
    const target = destination()
    writeFileSync(join(target, 'README.md'), 'kept')
    exportBuild(project(), target)
    expect(readdirSync(target).sort()).toEqual(['README.md', FOLDER])
    expect(readFileSync(join(target, 'README.md'), 'utf8')).toBe('kept')
  })

  it('removes the files of a previous export that are no longer delivered', () => {
    const target = destination()
    mkdirSync(join(target, FOLDER, 'dist'), { recursive: true })
    writeFileSync(join(target, FOLDER, 'dist', 'old.js'), 'old')
    exportBuild(project(), target)
    expect(listing(join(target, FOLDER))).not.toContain('dist/old.js')
  })

  it('creates the destination when it does not exist', () => {
    const target = join(destination(), 'nested', 'build')
    exportBuild(project(), target)
    expect(listing(join(target, FOLDER))).toContain('dist/client.js')
  })

  it.each(['dist/client.js', 'dist/server.js', 'fxmanifest.lua', 'README.md'])('refuses a delivered folder without %s and writes nothing', (path) => {
    const target = destination()
    expect(() => exportBuild(project(path), target)).toThrow(path)
    expect(readdirSync(target)).toEqual([])
  })
})

describe('tools/export-build: the destination', () => {
  it('refuses a destination inside a delivered folder', () => {
    const root = project()
    expect(() => exportBuild(root, join(root, FOLDER, 'dist'))).toThrow('destination')
  })

  it('refuses the source project itself as destination', () => {
    const root = project()
    expect(() => exportBuild(root, root)).toThrow('destination')
  })

  it('refuses a destination named like ..x inside the delivered folder', () => {
    const root = project()
    expect(() => exportBuild(root, join(root, FOLDER, '..x'))).toThrow('destination')
    expect(existsSync(join(root, FOLDER, '..x'))).toBe(false)
  })

  it('accepts a destination whose name starts with two dots when it is outside the project', () => {
    const target = join(destination(), '..kept')
    exportBuild(project(), target)
    expect(listing(join(target, FOLDER))).toContain('dist/client.js')
  })

  it('has no default path and names no private repository', () => {
    const source = readSource('tools/export-build.mjs')
    expect(source).not.toContain(HOME_FOLDER)
    expect(source).not.toMatch(PRIVATE_BUILD_REPOSITORY_NAME)
  })
})

describe('tools/export-build: links', () => {
  function linkTo(path: string): string {
    const link = join(mkdtempSync(join(tmpdir(), 'omk-export-link-')), 'link')
    symlinkSync(path, link)
    return link
  }

  it('refuses a destination that is a link to the project and leaves the project as it was', () => {
    const root = project()
    const before = listing(join(root, FOLDER))
    expect(() => exportBuild(root, linkTo(root))).toThrow('destination')
    expect(listing(join(root, FOLDER))).toEqual(before)
  })

  it('refuses a destination that is a link to the delivered folder, or to a folder below it', () => {
    const root = project()
    expect(() => exportBuild(root, linkTo(join(root, FOLDER)))).toThrow('destination')
    expect(() => exportBuild(root, join(linkTo(join(root, FOLDER)), 'dist'))).toThrow('destination')
  })

  it('refuses a destination that is a link, even to a harmless folder', () => {
    expect(() => exportBuild(project(), linkTo(destination()))).toThrow('is a symbolic link')
  })

  it('refuses a destination whose resource folder is a link, and does not write through it', () => {
    const target = destination()
    const elsewhere = destination()
    symlinkSync(elsewhere, join(target, FOLDER))
    expect(() => exportBuild(project(), target)).toThrow('is a symbolic link')
    expect(readdirSync(elsewhere)).toEqual([])
  })

  it('refuses a source file that is a link, so that nothing outside the project is copied', () => {
    const root = project()
    const secret = join(destination(), 'secret.txt')
    writeFileSync(secret, 'secret')
    symlinkSync(secret, join(root, FOLDER, 'dist', 'leak.js'))
    const target = destination()
    expect(() => exportBuild(root, target)).toThrow(`${join(root, FOLDER, 'dist', 'leak.js')}: symbolic link, refused`)
    expect(readdirSync(target)).toEqual([])
  })

  it.each(ROOT_FILES)('writes nothing when %s is missing at the root of the project', (name) => {
    const root = project()
    rmSync(join(root, name))
    const target = destination()
    expect(() => exportBuild(root, target)).toThrow(name)
    expect(readdirSync(target)).toEqual([])
  })

  it('refuses a delivered folder whose manifest names a file the export would not carry, and writes nothing', () => {
    const root = project()
    writeFileSync(join(root, FOLDER, 'fxmanifest.lua'), "client_scripts { 'lib/client.lua' }\n")
    const target = destination()
    expect(() => exportBuild(root, target)).toThrow('lib/client.lua')
    expect(readdirSync(target)).toEqual([])
  })
})

describe('tools/export-build: the command line', () => {
  function scriptThroughLink(name: string): string {
    const link = join(mkdtempSync(join(tmpdir(), 'omk-export-link-')), 'link')
    symlinkSync(join(process.cwd(), 'tools', name), link)
    return link
  }
  const script = join(process.cwd(), 'tools/export-build.mjs')

  it('exports to the destination argument', () => {
    const target = destination()
    const run = spawnSync('node', [script, target], { cwd: project(), encoding: 'utf8' })
    expect(run.status).toBe(0)
        expect(listing(join(target, FOLDER))).toContain('dist/client.js')
  })

  it('fails without a destination, or with two', () => {
    const run = spawnSync('node', [script], { cwd: project(), encoding: 'utf8' })
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('destination')
    expect(spawnSync('node', [script, destination(), destination()], { cwd: project() }).status).toBe(1)
  })

  it('fails when a script is missing', () => {
    expect(spawnSync('node', [script, destination()], { cwd: project('dist/client.js') }).status).toBe(1)
  })

  it('runs when the script is reached through a link', () => {
    const target = destination()
    const run = spawnSync('node', [scriptThroughLink('export-build.mjs'), target], { cwd: project(), encoding: 'utf8' })
    expect(run.status).toBe(0)
    expect(listing(join(target, FOLDER))).toContain('dist/client.js')
  })

  it('runs release when the script is reached through a link', () => {
    const root = project()
    writeFileSync(join(root, 'package.json'), '{"version":"0.1.0"}')
    const run = spawnSync('node', [scriptThroughLink('release.mjs')], { cwd: root, encoding: 'utf8' })
    expect(run.status).toBe(0)
    expect(existsSync(join(root, 'release', 'omk_access-0.1.0.zip'))).toBe(true)
  })
})

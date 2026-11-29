import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { exportBuild } from '../../tools/export-build.mjs'

const FAILING_FILE = 'dist/server.js'
const DESTINATION_FOLDER = 'destination'
const DISK_FAILURE = 'disk failure'

vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>()
  return {
    ...original,
    writeFileSync: (path: string, ...rest: unknown[]) => {
      if (String(path).includes(`/${DESTINATION_FOLDER}/`) && String(path).endsWith(FAILING_FILE)) throw new Error(DISK_FAILURE)
      return (original.writeFileSync as (...args: unknown[]) => void)(path, ...rest)
    },
  }
})

const delivered = ['fxmanifest.lua', 'dist/client.js', FAILING_FILE]

function project(): string {
  const root = mkdtempSync(join(tmpdir(), 'omk-export-failure-'))
  for (const path of delivered) {
    mkdirSync(dirname(join(root, 'omk_access', path)), { recursive: true })
    writeFileSync(join(root, 'omk_access', path), `new ${path}`)
  }
  writeFileSync(join(root, 'LICENSE'), 'MIT licence')
  writeFileSync(join(root, 'README.md'), 'readme')
  return root
}

describe('tools/export-build: a write that fails', () => {
  it('keeps the previous export whole and leaves no temporary folder behind', () => {
    const root = mkdtempSync(join(tmpdir(), 'omk-export-failure-root-'))
    const target = join(root, DESTINATION_FOLDER)
    mkdirSync(join(target, 'omk_access', 'dist'), { recursive: true })
    writeFileSync(join(target, 'omk_access', 'dist', 'old.js'), 'old')
    expect(() => exportBuild(project(), target)).toThrow(DISK_FAILURE)
    expect(readFileSync(join(target, 'omk_access', 'dist', 'old.js'), 'utf8')).toBe('old')
    expect(readdirSync(target).sort()).toEqual(['omk_access'])
  })
})

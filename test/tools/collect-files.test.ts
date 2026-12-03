import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { collectFiles } from '../../tools/collect-files.mjs'

function folderWith(files: readonly string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'omk-collect-'))
  for (const path of files) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), `content of ${path}`)
  }
  return root
}

describe('tools/collect-files', () => {
  it('lists every file below the folder with its path and content', () => {
    const files = collectFiles(folderWith(['a.txt', 'dist/b.js']))
    expect(files.map((file) => file.path).sort()).toEqual(['a.txt', 'dist/b.js'])
    expect(files.find((file) => file.path === 'dist/b.js')?.data.toString()).toBe('content of dist/b.js')
  })

  it('refuses a link to a file, even one that points outside the folder', () => {
    const root = folderWith(['a.txt'])
    symlinkSync(join(folderWith(['secret.txt']), 'secret.txt'), join(root, 'link.txt'))
    expect(() => collectFiles(root)).toThrow(`${join(root, 'link.txt')}: symbolic link, refused`)
  })

  it('refuses a link to a folder below the folder', () => {
    const root = folderWith(['a.txt'])
    symlinkSync(folderWith(['b.txt']), join(root, 'linked'))
    expect(() => collectFiles(root)).toThrow(`${join(root, 'linked')}: symbolic link, refused`)
  })

  it('refuses a folder that is itself a link', () => {
    const link = join(mkdtempSync(join(tmpdir(), 'omk-collect-link-')), 'link')
    symlinkSync(folderWith(['a.txt']), link)
    expect(() => collectFiles(link)).toThrow(`${link}: symbolic link, refused`)
  })
})

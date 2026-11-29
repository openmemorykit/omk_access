import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

function refuseLink(path, isLink) {
  if (isLink) throw new Error(`${path} : lien symbolique, refusé`)
}

export function collectFiles(root, prefix = '') {
  if (prefix === '') refuseLink(root, lstatSync(root).isSymbolicLink())
  return readdirSync(join(root, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    refuseLink(join(root, path), entry.isSymbolicLink())
    return entry.isDirectory() ? collectFiles(root, path) : [{ path, data: readFileSync(join(root, path)) }]
  })
}

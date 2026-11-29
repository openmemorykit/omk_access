import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { collectFiles } from './collect-files.mjs'
import { isMainModule } from './main-module.mjs'
import { manifestFileEntries } from './manifest-files.mjs'
import { createZip } from './zip.mjs'

const OUTPUT = 'release'
const ROOT_FILES = ['LICENSE', 'README.md']
const MANIFEST = 'fxmanifest.lua'
const REGEXP_CHARACTERS = /[.+?^${}()|[\]\\]/g
const WILDCARDS = /\*\*|\*/g
const WILDCARD_PATTERN = { '**': '.*', '*': '[^/]*' }
const WILDCARD_MARK = '*'

// One entry per resource: `required` files must exist, `delivered` patterns say which files go into the archive.
export const ACCESS = {
  folder: 'omk_access',
  required: ['fxmanifest.lua', 'dist/client.js', 'dist/server.js'],
  delivered: [/^fxmanifest\.lua$/, /^dist\/(client|server)\.js$/],
}
export const RESOURCES = [ACCESS]

export function isDelivered(resource, path) {
  return resource.delivered.some((pattern) => pattern.test(path))
}

function manifestPattern(entry) {
  const escaped = entry.replace(REGEXP_CHARACTERS, '\\$&')
  return new RegExp(`^${escaped.replace(WILDCARDS, (wildcard) => WILDCARD_PATTERN[wildcard])}$`)
}

function missingFromArchive(resource, entry, onDisk) {
  if (!entry.includes(WILDCARD_MARK)) return onDisk.some((file) => file.path === entry && isDelivered(resource, entry)) ? [] : [entry]
  const pattern = manifestPattern(entry)
  return onDisk.filter((file) => pattern.test(file.path) && !isDelivered(resource, file.path)).map((file) => file.path)
}

function checkManifestFiles(resource, manifest, onDisk) {
  const missing = manifestFileEntries(manifest).flatMap((entry) => missingFromArchive(resource, entry, onDisk).map((path) => ({ path, entry })))
  const [first] = missing
  if (first !== undefined) throw new Error(`${resource.folder}/${first.path} : nommé par le manifeste (${first.entry}), absent de l'archive : lance npm run build ou ajoute-le à \`delivered\` de tools/release.mjs`)
}

export function archiveName(resource, version) {
  return `${resource.folder}-${version}.zip`
}

// The files of the delivered folder, relative to it, with the licence file at its root.
export function collectDeliveredEntries(root, resource) {
  const onDisk = collectFiles(join(root, resource.folder))
  const delivered = onDisk.filter((file) => isDelivered(resource, file.path))
  for (const required of resource.required) {
    if (!delivered.some((file) => file.path === required)) throw new Error(`${resource.folder}/${required} absent : lance npm run build`)
  }
  checkManifestFiles(resource, delivered.find((file) => file.path === MANIFEST).data.toString('utf8'), onDisk)
  const copied = ROOT_FILES.map((name) => ({ path: name, data: readFileSync(join(root, name)) }))
  return [...delivered, ...copied].sort((left, right) => (left.path < right.path ? -1 : 1))
}

export function buildArchive(root, resource) {
  return createZip(collectDeliveredEntries(root, resource).map((file) => ({ name: `${resource.folder}/${file.path}`, data: file.data })))
}

function main() {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  try {
    const archives = RESOURCES.map((resource) => ({ name: archiveName(resource, version), data: buildArchive('.', resource) }))
    mkdirSync(OUTPUT, { recursive: true })
    for (const { name, data } of archives) {
      writeFileSync(join(OUTPUT, name), data)
      console.log(`${OUTPUT}/${name} : ${data.length} octets`)
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}

if (isMainModule(import.meta.url)) main()

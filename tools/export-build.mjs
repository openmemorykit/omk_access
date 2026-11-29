import { existsSync, lstatSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { isMainModule } from './main-module.mjs'
import { ACCESS, collectDeliveredEntries } from './release.mjs'

const USAGE = 'usage : node tools/export-build.mjs <destination>'
const PARENT = '..'
const PREVIOUS_SUFFIX = '.previous'

function isInside(parent, child) {
  const path = relative(parent, child)
  return path === '' || (path !== PARENT && !path.startsWith(`${PARENT}${sep}`) && !isAbsolute(path))
}

function realPathOf(path) {
  const missing = []
  let existing = resolve(path)
  while (!existsSync(existing)) {
    missing.unshift(basename(existing))
    existing = dirname(existing)
  }
  return join(realpathSync(existing), ...missing)
}

function isSymbolicLink(path) {
  return lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true
}

function checkDestination(root, destination, folders) {
  const target = resolve(destination)
  const realTarget = realPathOf(destination)
  const overlaps = isInside(realTarget, realPathOf(root)) || folders.some((folder) => isInside(realPathOf(join(root, folder)), realTarget))
  if (overlaps) throw new Error(`destination ${target} : elle ne peut pas contenir ni se trouver dans le projet livré`)
  for (const linked of [target, ...folders.map((folder) => join(target, folder))]) {
    if (isSymbolicLink(linked)) throw new Error(`destination ${target} : ${linked} est un lien symbolique, refusé`)
  }
}

// The resource is checked like the release archive before anything is written.
function entriesToExport(root) {
  return [{ folder: ACCESS.folder, entries: collectDeliveredEntries(root, ACCESS) }]
}

function writeEntries(folder, entries) {
  for (const entry of entries) {
    const path = join(folder, entry.path)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, entry.data)
  }
}

function replaceFolder(exported, staging) {
  const previous = `${staging}${PREVIOUS_SUFFIX}`
  const hadPrevious = existsSync(exported)
  if (hadPrevious) renameSync(exported, previous)
  try {
    renameSync(staging, exported)
  } catch (failure) {
    if (hadPrevious) renameSync(previous, exported)
    throw failure
  }
  rmSync(previous, { recursive: true, force: true })
}

// Copies the delivered resource folders to <destination>/<folder>.
// Nothing is written when the build is incomplete or the destination overlaps the source; every copy is
// written next to its final place and renamed, so a failure leaves the previous export whole.
export function exportBuild(root, destination) {
  const exported = entriesToExport(root)
  checkDestination(root, destination, exported.map(({ folder }) => folder))
  const target = resolve(destination)
  mkdirSync(target, { recursive: true })
  const stagings = exported.map(({ folder }) => join(target, `.${folder}-export-${process.pid}`))
  try {
    exported.forEach(({ entries }, index) => {
      rmSync(stagings[index], { recursive: true, force: true })
      writeEntries(stagings[index], entries)
    })
    exported.forEach(({ folder }, index) => replaceFolder(join(target, folder), stagings[index]))
  } finally {
    stagings.forEach((staging) => rmSync(staging, { recursive: true, force: true }))
  }
  return exported.flatMap(({ folder, entries }) => entries.map((entry) => `${folder}/${entry.path}`))
}

function main() {
  const destination = process.argv[2]
  if (destination === undefined || process.argv.length > 3) {
    console.error(`destination absente. ${USAGE}`)
    process.exit(1)
  }
  try {
    const files = exportBuild('.', destination)
    console.log(`${files.length} fichiers exportés dans ${resolve(destination)}`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}

if (isMainModule(import.meta.url)) main()

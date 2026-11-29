import { readFileSync, writeFileSync } from 'node:fs'
import { isMainModule } from './main-module.mjs'
import { RESOURCES } from './release.mjs'

const MANIFESTS = RESOURCES.map((resource) => `${resource.folder}/fxmanifest.lua`)
const PACKAGE = 'package.json'
const WRITE_FLAG = '--write'
const MANIFEST_VERSION = /^version\s+'([^']+)'\s*$/m
const VERSION_LITERAL = /^version\s+'[^']+'/m

export function manifestVersion(manifest) {
  return MANIFEST_VERSION.exec(manifest)?.[1]
}

export function checkVersions(manifest, packageJson, manifestPath) {
  const declared = manifestVersion(manifest)
  const expected = JSON.parse(packageJson).version
  return declared === expected ? undefined : `${manifestPath} : version ${String(declared)}, ${PACKAGE} : version ${String(expected)}`
}

export function writeManifestVersion(manifest, version) {
  if (manifestVersion(manifest) === undefined) return undefined
  return manifest.replace(VERSION_LITERAL, () => `version '${version}'`)
}

function fail(messages) {
  console.error(messages.join('\n'))
  process.exit(1)
}

function writeAll(version) {
  const written = MANIFESTS.map((path) => ({ path, text: writeManifestVersion(readFileSync(path, 'utf8'), version) }))
  const unwritable = written.filter(({ text }) => text === undefined)
  if (unwritable.length > 0) fail(unwritable.map(({ path }) => `${path} : aucune ligne version`))
  for (const { path, text } of written) writeFileSync(path, text)
}

function run(write) {
  const packageJson = readFileSync(PACKAGE, 'utf8')
  if (write) writeAll(JSON.parse(packageJson).version)
  const problems = MANIFESTS.map((path) => checkVersions(readFileSync(path, 'utf8'), packageJson, path)).filter((problem) => problem !== undefined)
  if (problems.length > 0) fail(problems)
}

if (isMainModule(import.meta.url)) run(process.argv.includes(WRITE_FLAG))

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isMainModule } from './main-module.mjs'

// A minimum, not a ceiling: the client script carries core, the SDK and valibot (about 76 000 characters at 0.1.0).
// Shorter than 50 000, one of them was left out by a broken import, and the script would fail in game.
export const CLIENT_BUNDLE_MIN_CHARS = 50_000

const FUNCTION_WRAPPER = /^("use strict";)?\(\(\)=>\{[\s\S]*\}\)\(\);?\s*$/
const MODULE_SYNTAX = /(^|[;}\n])(import|export)[\s{*"']/
const REQUIRE_CALL = /\brequire\(/
const TEXT_CODEC = /\bText(En|De)coder\b/
const VALIBOT_MARKER = '~standard'
const FILE_BY_SIDE = { client: 'client.js', server: 'server.js' }

const EVERY_SCRIPT = [
  { problem: 'not wrapped in a function', found: (code) => !FUNCTION_WRAPPER.test(code) },
  { problem: 'module syntax', found: (code) => MODULE_SYNTAX.test(code) },
  { problem: '@citizenfx package', found: (code) => code.includes('@citizenfx') },
  { problem: 'TextEncoder or TextDecoder', found: (code) => TEXT_CODEC.test(code) },
]
const RULES_BY_SIDE = {
  client: [
    { problem: 'require()', found: (code) => REQUIRE_CALL.test(code) },
    { problem: 'commonjs wrapper', found: (code) => code.includes('__commonJS') },
    { problem: 'too small to hold its imports', found: (code) => code.length < CLIENT_BUNDLE_MIN_CHARS },
    { problem: 'valibot missing', found: (code) => !code.includes(VALIBOT_MARKER) },
  ],
  server: [{ problem: 'module.exports', found: (code) => code.includes('module.exports') }],
}

export function bundleProblems(code, side) {
  return [...EVERY_SCRIPT, ...(RULES_BY_SIDE[side] ?? [])].filter((rule) => rule.found(code)).map((rule) => rule.problem)
}

function folderProblems(folder) {
  return Object.entries(FILE_BY_SIDE).flatMap(([side, file]) => {
    const path = join(folder, file)
    if (!existsSync(path)) return [`${file} : absent`]
    return bundleProblems(readFileSync(path, 'utf8'), side).map((problem) => `${file} : ${problem}`)
  })
}

function main(folder) {
  const problems = folderProblems(folder)
  if (problems.length === 0) return
  console.error(problems.join('\n'))
  process.exit(1)
}

if (isMainModule(import.meta.url)) main(process.argv[2] ?? '')

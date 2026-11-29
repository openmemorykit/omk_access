import { join } from 'node:path'
import { build, formatMessages } from 'esbuild'
import { isMainModule } from './main-module.mjs'

const DIST_FOLDER = 'omk_access/dist'
const TARGET = 'es2020'

const SIDES = [
  { entry: 'src/client/main.ts', output: 'client.js', format: 'iife', platform: 'neutral' },
  { entry: 'src/server/main.ts', output: 'server.js', format: 'iife', platform: 'node' },
]

export function scriptOptions(root, distFolder = join(root, DIST_FOLDER)) {
  return SIDES.map(({ entry, output, format, platform }) => ({
    entryPoints: [join(root, entry)],
    outfile: join(distFolder, output),
    bundle: true,
    minify: true,
    format,
    platform,
    target: TARGET,
    logLevel: 'silent',
  }))
}

async function buildOne(options) {
  const { warnings } = await build(options)
  if (warnings.length > 0) throw new Error((await formatMessages(warnings, { kind: 'warning' })).join('\n'))
}

export async function buildScripts(root = '.', distFolder = join(root, DIST_FOLDER)) {
  for (const options of scriptOptions(root, distFolder)) await buildOne(options)
}

async function main() {
  try {
    await buildScripts()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}

if (isMainModule(import.meta.url)) await main()

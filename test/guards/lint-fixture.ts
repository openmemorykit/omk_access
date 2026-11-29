import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import tseslint from 'typescript-eslint'
import { layerConfigs } from '../../eslint.layers.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const linter = new ESLint({
  cwd: ROOT,
  overrideConfigFile: true,
  overrideConfig: [{ files: ['**/*.ts'], languageOptions: { parser: tseslint.parser } }, ...layerConfigs],
})

export async function rulesBrokenBy(relativePath: string, code: string): Promise<string[]> {
  const [report] = await linter.lintText(code, { filePath: join(ROOT, relativePath) })
  return (report?.messages ?? []).map((message) => message.ruleId ?? 'parse-error')
}

export const RESTRICTED_IMPORTS = 'no-restricted-imports'
export const RESTRICTED_PROPERTIES = 'no-restricted-properties'
export const RESTRICTED_GLOBALS = 'no-restricted-globals'

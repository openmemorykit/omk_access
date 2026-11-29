export interface ScriptOptions {
  readonly entryPoints: readonly string[]
  readonly outfile: string
  readonly bundle: boolean
  readonly minify: boolean
  readonly format: 'iife'
  readonly platform: 'neutral' | 'node'
  readonly target: string
  readonly logLevel: 'silent'
}
export function scriptOptions(root: string, distFolder?: string): ScriptOptions[]
export function buildScripts(root?: string, distFolder?: string): Promise<void>

declare class Buffer extends Uint8Array {
  static from(data: string | readonly number[]): Buffer
  static alloc(size: number, fill?: string): Buffer
  toString(encoding?: 'utf8'): string
  equals(other: Uint8Array): boolean
}

declare const process: { cwd(): string }

interface ImportMeta {
  readonly url: string
}

declare module 'node:child_process' {
  export interface SpawnResult {
    readonly status: number | null
    readonly stdout: string
    readonly stderr: string
    readonly error?: Error
  }
  export function spawnSync(command: string, args: readonly string[], options?: { readonly cwd?: string; readonly encoding?: 'utf8' }): SpawnResult
}

declare module 'node:fs' {
  export interface Dirent {
    readonly name: string
    readonly parentPath: string
    isFile(): boolean
  }
  export function existsSync(path: string): boolean
  export function mkdirSync(path: string, options?: { readonly recursive?: boolean }): void
  export function mkdtempSync(prefix: string): string
  export function readdirSync(path: string, options: { readonly recursive: boolean; readonly withFileTypes: true }): Dirent[]
  export function readdirSync(path: string): string[]
  export function readFileSync(path: string | URL): Buffer
  export function readFileSync(path: string | URL, encoding: 'utf8'): string
  export function rmSync(path: string, options?: { readonly recursive?: boolean; readonly force?: boolean }): void
  export function symlinkSync(target: string, path: string): void
  export function writeFileSync(path: string, data: string | Uint8Array): void
}

declare module 'node:os' {
  export function tmpdir(): string
}

declare module 'node:path' {
  export function dirname(path: string): string
  export function join(...paths: readonly string[]): string
}

declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string
}

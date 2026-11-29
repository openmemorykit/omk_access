export interface CollectedFile {
  readonly path: string
  readonly data: Buffer
}
export function collectFiles(root: string, prefix?: string): CollectedFile[]

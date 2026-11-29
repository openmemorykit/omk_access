export interface Resource {
  readonly folder: string
  readonly required: readonly string[]
  readonly delivered: readonly RegExp[]
}
export interface DeliveredEntry {
  readonly path: string
  readonly data: Buffer
}
export const ACCESS: Resource
export const RESOURCES: readonly Resource[]
export function archiveName(resource: Resource, version: string): string
export function collectDeliveredEntries(root: string, resource: Resource): DeliveredEntry[]
export function buildArchive(root: string, resource: Resource): Buffer
export function isDelivered(resource: Resource, path: string): boolean

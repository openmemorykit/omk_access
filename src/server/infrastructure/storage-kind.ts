import type { ValueOf } from '@openmemorykit/core/shared'

export const ChoosableStorageKind = { Kvp: 'kvp', Mysql: 'mysql' } as const
export type ChoosableStorageKind = ValueOf<typeof ChoosableStorageKind>

export const StorageKind = { ...ChoosableStorageKind, Unknown: 'unknown' } as const
export type StorageKind = ValueOf<typeof StorageKind>

export const ALLOWED_STORAGE_KINDS = Object.values(ChoosableStorageKind).join(', ')

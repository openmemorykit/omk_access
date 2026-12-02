import type { ValueOf } from '@openmemorykit/core/shared'

export const StorageKind = { Kvp: 'kvp', Mysql: 'mysql' } as const
export type StorageKind = ValueOf<typeof StorageKind>

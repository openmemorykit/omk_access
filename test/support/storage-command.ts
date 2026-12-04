import type { StorageCommand } from '../../src/server/infrastructure/storage-command'
import { CopyOutcome } from '../../src/server/infrastructure/storage-copy'
import { StorageKind } from '../../src/server/infrastructure/storage-kind'

export const kvpStorage: StorageCommand = {
  kind: StorageKind.Kvp,
  copy: () => Promise.resolve({ outcome: CopyOutcome.RefusedNoDatabase }),
  pending: { count: () => 0, run: () => Promise.resolve() },
}

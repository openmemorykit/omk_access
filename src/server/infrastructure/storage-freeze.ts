import type { StorageRepository } from './open-repository'

export const FROZEN_ERROR = 'the storage is frozen by the copy to MySQL until the resource restarts'

export class StorageFrozenError extends Error {
  constructor() {
    super(FROZEN_ERROR)
  }
}

export interface StorageFreeze {
  isFrozen(): boolean
  freeze(): void
  thaw(): void
}

export function createStorageFreeze(): StorageFreeze {
  let frozen = false
  return {
    isFrozen: () => frozen,
    freeze: () => { frozen = true },
    thaw: () => { frozen = false },
  }
}

export function freezableRepository(repository: StorageRepository, freeze: StorageFreeze): StorageRepository {
  const refuseIfFrozen = (): void => {
    if (!freeze.isFrozen()) return
    throw new StorageFrozenError()
  }
  return {
    startState: repository.startState,
    load: () => repository.load(),
    pendingWrites: () => repository.pendingWrites(),
    saveRecord(record) {
      refuseIfFrozen()
      repository.saveRecord(record)
    },
    deleteRecord(identifier) {
      refuseIfFrozen()
      repository.deleteRecord(identifier)
    },
    saveSettings(settings) {
      refuseIfFrozen()
      repository.saveSettings(settings)
    },
  }
}

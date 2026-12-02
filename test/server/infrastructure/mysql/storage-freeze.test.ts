import { describe, expect, it } from 'vitest'
import { FROZEN_ERROR, createStorageFreeze, freezableRepository } from '../../../../src/server/infrastructure/storage-freeze'
import { FakeLog, FakeRepository, LICENSE_IDENTIFIER, LogLineKind, RepositoryCallKind, recordOf } from '../../../support/fake-ports'

function frozenSetup(): { repository: ReturnType<typeof freezableRepository>, inner: FakeRepository, log: FakeLog, freeze: ReturnType<typeof createStorageFreeze> } {
  const inner = new FakeRepository({ records: [recordOf(LICENSE_IDENTIFIER)], settings: null })
  const log = new FakeLog()
  const freeze = createStorageFreeze()
  const repository = freezableRepository(Object.assign(inner, { pendingWrites: () => 3 }), freeze, log)
  return { repository, inner, log, freeze }
}

describe('storage freeze', () => {
  it('passes reads and writes through while it is not frozen', () => {
    const { repository, inner, log } = frozenSetup()
    repository.saveRecord(recordOf(LICENSE_IDENTIFIER))
    repository.deleteRecord(LICENSE_IDENTIFIER)
    repository.saveSettings({ whitelistEnabled: true, queueEnabled: false })
    expect(inner.calls.map((call) => call.kind)).toEqual([RepositoryCallKind.SaveRecord, RepositoryCallKind.DeleteRecord, RepositoryCallKind.SaveSettings])
    expect(repository.load().records).toHaveLength(1)
    expect(repository.pendingWrites()).toBe(3)
    expect(log.lines).toEqual([])
  })

  it('refuses every write with one line while frozen, and lets them through again once thawed', () => {
    const { repository, inner, log, freeze } = frozenSetup()
    freeze.freeze()
    expect(() => repository.saveRecord(recordOf(LICENSE_IDENTIFIER))).toThrow(FROZEN_ERROR)
    expect(() => repository.deleteRecord(LICENSE_IDENTIFIER)).toThrow(FROZEN_ERROR)
    expect(() => repository.saveSettings({ whitelistEnabled: true, queueEnabled: false })).toThrow(FROZEN_ERROR)
    expect(inner.calls).toEqual([])
    expect(log.kinds()).toEqual([LogLineKind.StorageFrozen, LogLineKind.StorageFrozen, LogLineKind.StorageFrozen])
    expect(repository.load().records).toHaveLength(1)
    freeze.thaw()
    repository.deleteRecord(LICENSE_IDENTIFIER)
    expect(inner.calls).toHaveLength(1)
  })
})

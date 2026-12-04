import { describe, expect, it } from 'vitest'
import { FROZEN_ERROR, createStorageFreeze, freezableRepository } from '../../../../src/server/infrastructure/storage-freeze'
import { StartState } from '../../../../src/server/infrastructure/start-state'
import { FakeRepository, LICENSE_IDENTIFIER, RepositoryCallKind, recordOf } from '../../../support/fake-ports'

function frozenSetup(): { repository: ReturnType<typeof freezableRepository>, inner: FakeRepository, freeze: ReturnType<typeof createStorageFreeze> } {
  const inner = new FakeRepository({ records: [recordOf(LICENSE_IDENTIFIER)], settings: null })
  const freeze = createStorageFreeze()
  const repository = freezableRepository(Object.assign(inner, { pendingWrites: () => 3, startState: StartState.Open }), freeze)
  return { repository, inner, freeze }
}

describe('storage freeze', () => {
  it('passes reads and writes through while it is not frozen', () => {
    const { repository, inner } = frozenSetup()
    repository.saveRecord(recordOf(LICENSE_IDENTIFIER))
    repository.deleteRecord(LICENSE_IDENTIFIER)
    repository.saveSettings({ whitelistEnabled: true, queueEnabled: false })
    expect(inner.calls.map((call) => call.kind)).toEqual([RepositoryCallKind.SaveRecord, RepositoryCallKind.DeleteRecord, RepositoryCallKind.SaveSettings])
    expect(repository.load().records).toHaveLength(1)
    expect(repository.pendingWrites()).toBe(3)
  })

  it('refuses every write while frozen, and lets them through again once thawed', () => {
    const { repository, inner, freeze } = frozenSetup()
    freeze.freeze()
    expect(() => repository.saveRecord(recordOf(LICENSE_IDENTIFIER))).toThrow(FROZEN_ERROR)
    expect(() => repository.deleteRecord(LICENSE_IDENTIFIER)).toThrow(FROZEN_ERROR)
    expect(() => repository.saveSettings({ whitelistEnabled: true, queueEnabled: false })).toThrow(FROZEN_ERROR)
    expect(inner.calls).toEqual([])
    expect(repository.load().records).toHaveLength(1)
    freeze.thaw()
    repository.deleteRecord(LICENSE_IDENTIFIER)
    expect(inner.calls).toHaveLength(1)
  })
})

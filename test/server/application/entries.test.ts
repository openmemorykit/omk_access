import { describe, expect, it } from 'vitest'
import { ChangeKind } from '../../../src/server/application/ports'
import { AcceptedKind, ENTRY_LABEL_MAX_LENGTH, EntryError } from '../../../src/shared'
import {
  ADMIN,
  CONSOLE,
  DISCORD_IDENTIFIER,
  LICENSE_IDENTIFIER,
  LogLineKind,
  OTHER_LICENSE,
  RepositoryCallKind,
  START,
  recordOf,
  recordsOf,
} from '../../support/fake-ports'
import { serviceWith, unavailableService } from './service-fixture'

describe('addEntry', () => {
  it('creates an allowed record, writes it, then names the actor', () => {
    const { service, ports } = serviceWith([])
    ports.identity.connected = new Set([LICENSE_IDENTIFIER])
    const result = service.addEntry(ADMIN, LICENSE_IDENTIFIER.toUpperCase(), 'Sam')
    expect(result).toEqual({ ok: true, value: { identifier: LICENSE_IDENTIFIER, label: 'Sam', addedAt: START, online: true, allowed: true, priority: null } })
    expect(ports.repository.calls).toEqual([{
      kind: RepositoryCallKind.SaveRecord,
      record: { identifier: LICENSE_IDENTIFIER, label: 'Sam', allowed: true, priority: null, addedBy: 'Admin', addedAt: START },
    }])
    expect(ports.log.changes()).toEqual([{ actor: ADMIN, change: { kind: ChangeKind.Added, identifier: LICENSE_IDENTIFIER } }])
    expect(service.listPage(1)).toMatchObject({ ok: true, value: { total: 1 } })
  })

  it('names the console as author of a record it adds', () => {
    const { service, ports } = serviceWith([])
    service.addEntry(CONSOLE, LICENSE_IDENTIFIER, '')
    expect(ports.repository.calls[0]).toMatchObject({ record: { addedBy: 'console' } })
  })

  it('refuses a record already allowed as a duplicate', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER)])
    expect(service.addEntry(ADMIN, LICENSE_IDENTIFIER, 'Sam')).toEqual({ ok: false, error: EntryError.Duplicate })
    expect(ports.repository.calls).toEqual([])
  })

  it('refuses the 1001st record, records with only a level counting', () => {
    const { service } = serviceWith([...recordsOf(999), recordOf(OTHER_LICENSE, { allowed: false, priority: 'vip' })])
    expect(service.addEntry(ADMIN, LICENSE_IDENTIFIER, '')).toEqual({ ok: false, error: EntryError.Full })
  })

  it('accepts the 1000th record', () => {
    const { service } = serviceWith(recordsOf(999))
    expect(service.addEntry(ADMIN, LICENSE_IDENTIFIER, '').ok).toBe(true)
  })

  it('refuses a label of 33 units and accepts « Réunion d\'été » counted as the kit counts', () => {
    const { service } = serviceWith([])
    expect(service.addEntry(ADMIN, LICENSE_IDENTIFIER, 'a'.repeat(ENTRY_LABEL_MAX_LENGTH + 1))).toEqual({ ok: false, error: EntryError.LabelTooLong })
    expect(service.addEntry(ADMIN, LICENSE_IDENTIFIER, 'Réunion d\'été Réunion d\'été').ok).toBe(true)
    expect(service.addEntry(ADMIN, OTHER_LICENSE, 'é'.repeat(ENTRY_LABEL_MAX_LENGTH)).ok).toBe(true)
  })

  it('refuses an invalid identifier and a kind not accepted', () => {
    const { service } = serviceWith([])
    expect(service.addEntry(ADMIN, 'license:abc', '')).toEqual({ ok: false, error: EntryError.InvalidFormat })
    expect(service.addEntry(ADMIN, DISCORD_IDENTIFIER, '')).toEqual({ ok: false, error: EntryError.KindNotAccepted })
  })

  it('turns a record with a level into an allowed one, level and author kept', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER, { allowed: false, priority: 'vip', label: 'Old', addedBy: 'Kim' })])
    const result = service.addEntry(ADMIN, LICENSE_IDENTIFIER, '')
    expect(result).toMatchObject({ ok: true, value: { allowed: true, priority: 'vip', label: 'Old' } })
    expect(ports.repository.calls[0]).toMatchObject({ record: { allowed: true, priority: 'vip', addedBy: 'Kim', addedAt: START } })
    expect(service.addEntry(ADMIN, OTHER_LICENSE, '').ok).toBe(true)
  })

  it('takes the new label of a record with a level when one is given', () => {
    const { service } = serviceWith([recordOf(LICENSE_IDENTIFIER, { allowed: false, priority: 'vip', label: 'Old' })])
    expect(service.addEntry(ADMIN, LICENSE_IDENTIFIER, 'New')).toMatchObject({ ok: true, value: { label: 'New' } })
  })

  it('keeps memory intact and answers unavailable when the write throws', () => {
    const { service, ports } = serviceWith([])
    ports.repository.failWrites = true
    expect(service.addEntry(ADMIN, LICENSE_IDENTIFIER, '')).toEqual({ ok: false, error: EntryError.Unavailable })
    expect(service.listPage(1)).toMatchObject({ ok: true, value: { total: 0 } })
    expect(ports.log.lines.map((line) => line.kind)).toEqual([LogLineKind.StorageFailure])
  })

  it('answers unavailable while the state is unavailable', () => {
    const { service } = unavailableService()
    expect(service.addEntry(CONSOLE, LICENSE_IDENTIFIER, '')).toEqual({ ok: false, error: EntryError.Unavailable })
  })
})

describe('removeEntry', () => {
  it('answers notFound for an absent record or one not allowed', () => {
    const { service } = serviceWith([recordOf(OTHER_LICENSE, { allowed: false, priority: 'vip' })])
    expect(service.removeEntry(ADMIN, LICENSE_IDENTIFIER)).toEqual({ ok: false, error: EntryError.NotFound })
    expect(service.removeEntry(ADMIN, OTHER_LICENSE)).toEqual({ ok: false, error: EntryError.NotFound })
  })

  it('keeps a record with a level, no longer allowed, and returns it', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER, { priority: 'vip' })])
    const result = service.removeEntry(ADMIN, LICENSE_IDENTIFIER)
    expect(result).toEqual({ ok: true, value: { identifier: LICENSE_IDENTIFIER, record: { identifier: LICENSE_IDENTIFIER, label: 'Alex', addedAt: START, online: false, allowed: false, priority: 'vip' } } })
    expect(ports.repository.calls).toEqual([{ kind: RepositoryCallKind.SaveRecord, record: recordOf(LICENSE_IDENTIFIER, { priority: 'vip', allowed: false }) }])
    expect(service.listPage(1)).toMatchObject({ ok: true, value: { total: 0 } })
    expect(service.priorityPage(1).total).toBe(1)
    expect(ports.log.changes()).toEqual([{ actor: ADMIN, change: { kind: ChangeKind.Removed, identifier: LICENSE_IDENTIFIER } }])
  })

  it('deletes a record without a level from the storage and returns the normalized identifier without a record', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER)])
    expect(service.removeEntry(CONSOLE, LICENSE_IDENTIFIER.toUpperCase())).toEqual({ ok: true, value: { identifier: LICENSE_IDENTIFIER, record: null } })
    expect(ports.repository.calls).toEqual([{ kind: RepositoryCallKind.DeleteRecord, identifier: LICENSE_IDENTIFIER }])
    expect(service.status().total).toBe(0)
  })

  it('removes a record whose kind left the accepted kinds', () => {
    const { service } = serviceWith([recordOf(DISCORD_IDENTIFIER)])
    expect(service.removeEntry(ADMIN, DISCORD_IDENTIFIER)).toEqual({ ok: true, value: { identifier: DISCORD_IDENTIFIER, record: null } })
  })

  it('answers invalidFormat for an invalid identifier or an unknown kind', () => {
    const { service } = serviceWith([])
    expect(service.removeEntry(ADMIN, 'license:abc')).toEqual({ ok: false, error: EntryError.InvalidFormat })
    expect(service.removeEntry(ADMIN, 'xbl:2535412345678901')).toEqual({ ok: false, error: EntryError.InvalidFormat })
  })

  it('keeps memory intact when the write throws, and answers unavailable while the state is', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER)])
    ports.repository.failWrites = true
    expect(service.removeEntry(ADMIN, LICENSE_IDENTIFIER)).toEqual({ ok: false, error: EntryError.Unavailable })
    expect(service.listPage(1)).toMatchObject({ ok: true, value: { total: 1 } })
    expect(unavailableService().service.removeEntry(ADMIN, LICENSE_IDENTIFIER)).toEqual({ ok: false, error: EntryError.Unavailable })
  })
})

describe('removeRecord', () => {
  it('deletes an allowed record with a level in one write, then from memory, naming the actor', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER, { priority: 'vip' })])
    expect(service.removeRecord(ADMIN, LICENSE_IDENTIFIER)).toEqual({ ok: true, value: undefined })
    expect(ports.repository.calls).toEqual([{ kind: RepositoryCallKind.DeleteRecord, identifier: LICENSE_IDENTIFIER }])
    expect(service.status()).toMatchObject({ total: 0, prioritized: 0 })
    expect(ports.log.changes()).toEqual([{ actor: ADMIN, change: { kind: ChangeKind.RecordRemoved, identifier: LICENSE_IDENTIFIER } }])
  })

  it('answers notFound for an absent record and invalidFormat for an invalid identifier', () => {
    const { service } = serviceWith([])
    expect(service.removeRecord(ADMIN, LICENSE_IDENTIFIER)).toEqual({ ok: false, error: EntryError.NotFound })
    expect(service.removeRecord(ADMIN, 'license: abc')).toEqual({ ok: false, error: EntryError.InvalidFormat })
  })

  it('keeps memory intact and answers unavailable when the write throws', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER, { priority: 'vip' })])
    ports.repository.failWrites = true
    expect(service.removeRecord(ADMIN, LICENSE_IDENTIFIER)).toEqual({ ok: false, error: EntryError.Unavailable })
    expect(service.status()).toMatchObject({ total: 1, prioritized: 1 })
    expect(ports.log.changes()).toEqual([])
  })

  it('answers unavailable while the state is unavailable', () => {
    const { service } = unavailableService()
    expect(service.removeRecord(ADMIN, LICENSE_IDENTIFIER)).toEqual({ ok: false, error: EntryError.Unavailable })
  })

  it('removes a record whose kind left the accepted kinds', () => {
    const { service, ports } = serviceWith([recordOf(DISCORD_IDENTIFIER, { allowed: false, priority: 'vip' })])
    expect(ports.config.accepted).toEqual([AcceptedKind.License])
    expect(service.removeRecord(ADMIN, DISCORD_IDENTIFIER).ok).toBe(true)
  })
})

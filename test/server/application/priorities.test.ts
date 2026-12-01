import { describe, expect, it } from 'vitest'
import { ChangeKind } from '../../../src/server/application/ports'
import { ENTRY_LABEL_MAX_LENGTH, EntryError } from '../../../src/shared'
import {
  ADMIN,
  CONSOLE,
  DISCORD_IDENTIFIER,
  LEVELS,
  LICENSE_IDENTIFIER,
  OTHER_LICENSE,
  RepositoryCallKind,
  START,
  recordOf,
  recordsOf,
} from '../../support/fake-ports'
import { serviceWith, unavailableService } from './service-fixture'

describe('setPriority', () => {
  it('refuses a level absent from the convar', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER)])
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, 'gold')).toEqual({ ok: false, error: EntryError.UnknownLevel })
    expect(ports.repository.calls).toEqual([])
  })

  it('creates a record when needed, not allowed, with its label, naming the actor', () => {
    const { service, ports } = serviceWith([])
    const result = service.setPriority(ADMIN, LICENSE_IDENTIFIER, 'vip', 'Sam')
    expect(result).toEqual({ ok: true, value: { identifier: LICENSE_IDENTIFIER, label: 'Sam', addedAt: START, online: false, allowed: false, priority: 'vip' } })
    expect(ports.repository.calls).toEqual([{
      kind: RepositoryCallKind.SaveRecord,
      record: { identifier: LICENSE_IDENTIFIER, label: 'Sam', allowed: false, priority: 'vip', addedBy: 'Admin', addedAt: START },
    }])
    expect(ports.log.changes()).toEqual([{ actor: ADMIN, change: { kind: ChangeKind.Priority, identifier: LICENSE_IDENTIFIER, priority: 'vip' } }])
  })

  it('creates a record with an empty label when none is given', () => {
    const { service } = serviceWith([])
    expect(service.setPriority(CONSOLE, LICENSE_IDENTIFIER, 'staff')).toMatchObject({ ok: true, value: { label: '' } })
  })

  it('changes the level of an existing record and keeps its label unless a new one is given', () => {
    const { service } = serviceWith([recordOf(LICENSE_IDENTIFIER, { priority: 'vip' })])
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, 'staff')).toMatchObject({ ok: true, value: { priority: 'staff', label: 'Alex', allowed: true } })
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, 'vip', 'Sam')).toMatchObject({ ok: true, value: { label: 'Sam' } })
  })

  it('neither writes nor logs a level that does not change', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER, { priority: 'vip' })])
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, 'vip')).toMatchObject({ ok: true, value: { priority: 'vip', label: 'Alex' } })
    expect(ports.repository.calls).toEqual([])
    expect(ports.log.changes()).toEqual([])
  })

  it('deletes a record not allowed when its level is cleared, and returns null', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER, { allowed: false, priority: 'vip' })])
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, null)).toEqual({ ok: true, value: null })
    expect(ports.repository.calls).toEqual([{ kind: RepositoryCallKind.DeleteRecord, identifier: LICENSE_IDENTIFIER }])
    expect(service.priorityPage(1).total).toBe(0)
    expect(ports.log.changes()).toEqual([{ actor: ADMIN, change: { kind: ChangeKind.Priority, identifier: LICENSE_IDENTIFIER, priority: null } }])
  })

  it('keeps an allowed record when its level is cleared', () => {
    const { service } = serviceWith([recordOf(LICENSE_IDENTIFIER, { priority: 'vip' })])
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, null)).toMatchObject({ ok: true, value: { allowed: true, priority: null } })
    expect(service.listPage(1)).toMatchObject({ ok: true, value: { total: 1 } })
  })

  it('answers notFound when clearing the level of an absent record', () => {
    const { service } = serviceWith([])
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, null)).toEqual({ ok: false, error: EntryError.NotFound })
  })

  it('refuses the 1001st record as full, but changes an existing one', () => {
    const { service } = serviceWith(recordsOf(1000))
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, 'vip')).toEqual({ ok: false, error: EntryError.Full })
    expect(service.setPriority(ADMIN, recordsOf(1)[0]?.identifier ?? '', 'vip').ok).toBe(true)
  })

  it('refuses an invalid identifier, a label too long, and a new record of a kind not accepted', () => {
    const { service } = serviceWith([recordOf(DISCORD_IDENTIFIER, { allowed: false, priority: 'vip' })])
    expect(service.setPriority(ADMIN, 'license:abc', 'vip')).toEqual({ ok: false, error: EntryError.InvalidFormat })
    expect(service.setPriority(ADMIN, 'xbl:2535412345678901', 'vip')).toEqual({ ok: false, error: EntryError.KindNotAccepted })
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, 'vip', 'a'.repeat(ENTRY_LABEL_MAX_LENGTH + 1))).toEqual({ ok: false, error: EntryError.LabelTooLong })
    expect(service.setPriority(ADMIN, 'discord:223456789012345678', 'vip')).toEqual({ ok: false, error: EntryError.KindNotAccepted })
    expect(service.setPriority(ADMIN, DISCORD_IDENTIFIER, null)).toEqual({ ok: true, value: null })
  })

  it('keeps memory intact when the write throws, and answers unavailable while the state is', () => {
    const { service, ports } = serviceWith([])
    ports.repository.failWrites = true
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, 'vip')).toEqual({ ok: false, error: EntryError.Unavailable })
    expect(service.priorityPage(1).total).toBe(0)
    expect(unavailableService().service.setPriority(ADMIN, LICENSE_IDENTIFIER, 'vip')).toEqual({ ok: false, error: EntryError.Unavailable })
  })

  it('keeps a stored level that left the convar as it is, shown in the priority page', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER, { allowed: false, priority: 'gold' })])
    expect(ports.config.levels).toEqual(LEVELS)
    expect(service.priorityPage(1).entries.map((entry) => entry.priority)).toEqual(['gold'])
    expect(ports.repository.calls).toEqual([])
  })

  it('reads the configured levels at each call', () => {
    const { service, ports } = serviceWith([])
    ports.config.levels = [{ name: 'gold', weight: 10 }]
    expect(service.levels()).toEqual([{ name: 'gold', weight: 10 }])
    expect(service.setPriority(ADMIN, OTHER_LICENSE, 'gold').ok).toBe(true)
    expect(service.setPriority(ADMIN, LICENSE_IDENTIFIER, 'vip')).toEqual({ ok: false, error: EntryError.UnknownLevel })
  })
})

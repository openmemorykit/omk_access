import { describe, expect, it } from 'vitest'
import { createAccessService } from '../../../src/server/application/access-service'
import { ChangeKind } from '../../../src/server/application/ports'
import { AdmissionKind } from '../../../src/server/domain/admission-decision'
import { EntryError } from '../../../src/shared'
import { ADMIN, CONSOLE, DISCORD_IDENTIFIER, LICENSE_IDENTIFIER, LogLineKind, PLAYER_SOURCE, RepositoryCallKind, fakePorts, recordOf } from '../../support/fake-ports'
import { serviceWith, unavailableService } from './service-fixture'

describe('loading the state', () => {
  it('opens the server and keeps the queue off when the storage holds no settings yet', () => {
    const { service, ports } = serviceWith([], null)
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    expect(service.checkConnection(PLAYER_SOURCE, 'Sam')).toEqual({ kind: AdmissionKind.Open })
    expect(ports.queueSwitch.applied).toEqual([false])
    expect(service.status()).toMatchObject({ whitelistEnabled: false, storage: 'ready' })
  })

  it('applies the stored queue switch once loaded', () => {
    const { ports } = serviceWith([], { whitelistEnabled: false, queueEnabled: true })
    expect(ports.queueSwitch.applied).toEqual([true])
  })

  it('becomes unavailable, writes one storage line and keeps the queue off when loading throws', () => {
    const { service, ports } = unavailableService()
    expect(ports.queueSwitch.applied).toEqual([false])
    expect(ports.log.lines.filter((line) => line.kind === LogLineKind.StorageFailure)).toHaveLength(1)
    expect(service.status().storage).toBe('unavailable')
  })

  it('shows in the status the writes still waiting for the database', () => {
    const ports = fakePorts()
    const service = createAccessService(ports)
    expect(service.status().pendingWrites).toBe(0)
    ports.writeBacklog.count = 2
    expect(service.status().pendingWrites).toBe(2)
  })

  it('reads the storage once, at creation', () => {
    const ports = fakePorts({ records: [recordOf(LICENSE_IDENTIFIER)], settings: null })
    const service = createAccessService(ports)
    ports.repository.loadFailure = new Error('never read again')
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    service.setWhitelistEnabled(CONSOLE, true)
    expect(service.checkConnection(PLAYER_SOURCE, 'Sam').kind).toBe(AdmissionKind.Admitted)
  })
})

describe('setWhitelistEnabled', () => {
  it('writes the settings, then remembers them, then names the actor', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER)], null)
    expect(service.setWhitelistEnabled(ADMIN, true)).toEqual({ ok: true, value: undefined })
    expect(ports.repository.calls).toEqual([{ kind: RepositoryCallKind.SaveSettings, settings: { whitelistEnabled: true, queueEnabled: false } }])
    expect(service.status().whitelistEnabled).toBe(true)
    expect(ports.log.changes()).toEqual([{ actor: ADMIN, change: { kind: ChangeKind.WhitelistEnabled, enabled: true } }])
  })

  it('refuses to enable an empty whitelist for a player, records with only a level not counting', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER, { allowed: false, priority: 'vip' })], null)
    expect(service.setWhitelistEnabled(ADMIN, true)).toEqual({ ok: false, error: EntryError.Empty })
    expect(ports.repository.calls).toEqual([])
  })

  it('refuses to enable a whitelist whose only allowed record is of a kind left out of the convar', () => {
    const { service, ports } = serviceWith([recordOf(DISCORD_IDENTIFIER)], null)
    expect(service.setWhitelistEnabled(ADMIN, true)).toEqual({ ok: false, error: EntryError.Empty })
    expect(ports.repository.calls).toEqual([])
  })

  it('lets the console enable an empty whitelist, and anyone disable it', () => {
    const { service } = serviceWith([], null)
    expect(service.setWhitelistEnabled(CONSOLE, true).ok).toBe(true)
    expect(service.setWhitelistEnabled(ADMIN, false).ok).toBe(true)
    expect(service.status().whitelistEnabled).toBe(false)
  })

  it('keeps memory intact and answers unavailable when the write throws', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER)], null)
    ports.repository.failWrites = true
    expect(service.setWhitelistEnabled(ADMIN, true)).toEqual({ ok: false, error: EntryError.Unavailable })
    expect(service.status().whitelistEnabled).toBe(false)
    expect(ports.log.changes()).toEqual([])
    expect(ports.log.lines.map((line) => line.kind)).toEqual([LogLineKind.StorageFailure])
  })

  it('refuses every write while the state is unavailable', () => {
    const { service, ports } = unavailableService()
    expect(service.setWhitelistEnabled(CONSOLE, true)).toEqual({ ok: false, error: EntryError.Unavailable })
    expect(service.setQueueEnabled(CONSOLE, true)).toEqual({ ok: false, error: EntryError.Unavailable })
    expect(ports.repository.calls).toEqual([])
  })
})

describe('setQueueEnabled', () => {
  it('writes the settings, then remembers them, names the actor, then applies the switch', () => {
    const { service, ports } = serviceWith([], null)
    expect(service.setQueueEnabled(ADMIN, true)).toEqual({ ok: true, value: undefined })
    expect(ports.repository.calls).toEqual([{ kind: RepositoryCallKind.SaveSettings, settings: { whitelistEnabled: false, queueEnabled: true } }])
    expect(ports.log.changes()).toEqual([{ actor: ADMIN, change: { kind: ChangeKind.QueueEnabled, enabled: true } }])
    expect(ports.queueSwitch.applied).toEqual([false, true])
  })

  it('leaves the queue as the only source of « queue enabled » (M13)', () => {
    const { service } = serviceWith([], null)
    expect(service.status()).not.toHaveProperty('queueEnabled')
  })

  it('has written and logged the switch when applying it throws, and lets the error out (M13)', () => {
    const { service, ports } = serviceWith([], null)
    ports.queueSwitch.apply = () => { throw new Error('queue broken') }
    expect(() => service.setQueueEnabled(ADMIN, true)).toThrow('queue broken')
    expect(ports.repository.calls).toEqual([{ kind: RepositoryCallKind.SaveSettings, settings: { whitelistEnabled: false, queueEnabled: true } }])
    expect(ports.log.changes()).toEqual([{ actor: ADMIN, change: { kind: ChangeKind.QueueEnabled, enabled: true } }])
  })

  it('never applies the switch when the write throws, and keeps memory intact', () => {
    const { service, ports } = serviceWith([], null)
    ports.repository.failWrites = true
    expect(service.setQueueEnabled(CONSOLE, true)).toEqual({ ok: false, error: EntryError.Unavailable })
    expect(ports.queueSwitch.applied).toEqual([false])
    ports.repository.failWrites = false
    service.setWhitelistEnabled(CONSOLE, true)
    expect(ports.repository.calls.at(-1)).toEqual({ kind: RepositoryCallKind.SaveSettings, settings: { whitelistEnabled: true, queueEnabled: false } })
  })
})

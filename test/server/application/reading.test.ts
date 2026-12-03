import { describe, expect, it } from 'vitest'
import { AdmissionKind } from '../../../src/server/domain/admission-decision'
import { AcceptedKind, EntryError } from '../../../src/shared'
import {
  DISCORD_IDENTIFIER,
  LEVELS,
  LICENSE_IDENTIFIER,
  OTHER_LICENSE,
  PLAYER_SOURCE,
  STEAM_IDENTIFIER,
  recordOf,
  recordsOf,
} from '../../support/fake-ports'
import { serviceWith, unavailableService } from './service-fixture'

describe('listPage and priorityPage', () => {
  it('pages the allowed records with the whitelist switch and the online badge', () => {
    const { service, ports } = serviceWith([...recordsOf(51), recordOf(OTHER_LICENSE, { allowed: false, priority: 'vip' })])
    ports.identity.connected = new Set([recordsOf(51)[50]?.identifier ?? ''])
    const page = service.listPage(9)
    expect(page).toMatchObject({ ok: true, value: { whitelistEnabled: true, page: 2, pageCount: 2, total: 51 } })
    expect(page.ok ? page.value.entries.map((entry) => entry.online) : []).toEqual([true])
  })

  it('pages only the records with a level', () => {
    const { service } = serviceWith([recordOf(LICENSE_IDENTIFIER), recordOf(OTHER_LICENSE, { allowed: false, priority: 'vip' })])
    expect(service.priorityPage(1).entries.map((entry) => entry.identifier)).toEqual([OTHER_LICENSE])
  })

  it('answers unavailable for the whitelist page while the state is unavailable, instead of a whitelist that reads as off (t2 Minor 5)', () => {
    const { service } = unavailableService()
    expect(service.listPage(1)).toEqual({ ok: false, error: EntryError.Unavailable })
  })

  it('shows an empty priority page while the state is unavailable', () => {
    const { service } = unavailableService()
    expect(service.priorityPage(1)).toEqual({ page: 1, pageCount: 1, total: 0, entries: [] })
  })
})

describe('queueProfile', () => {
  it('gives the first accepted identifier and the levels of every record of the player', () => {
    const { service, ports } = serviceWith([
      recordOf(LICENSE_IDENTIFIER, { priority: 'vip' }),
      recordOf(DISCORD_IDENTIFIER, { allowed: false, priority: 'staff' }),
      recordOf(STEAM_IDENTIFIER, { priority: 'gold' }),
    ])
    ports.config.accepted = [AcceptedKind.Discord, AcceptedKind.License]
    ports.identity.identifiers.set(PLAYER_SOURCE, [STEAM_IDENTIFIER, LICENSE_IDENTIFIER.toUpperCase(), DISCORD_IDENTIFIER])
    expect(service.queueProfile(PLAYER_SOURCE)).toEqual({ identifier: DISCORD_IDENTIFIER, priorities: ['vip', 'staff'] })
  })

  it('gives no level to a player without a record, and no identifier without an accepted one', () => {
    const { service, ports } = serviceWith([recordOf(OTHER_LICENSE, { priority: 'vip' })])
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    expect(service.queueProfile(PLAYER_SOURCE)).toEqual({ identifier: LICENSE_IDENTIFIER, priorities: [] })
    expect(service.queueProfile(PLAYER_SOURCE + 1)).toEqual({ identifier: null, priorities: [] })
  })

  it('still gives the identifier while the state is unavailable, without levels', () => {
    const { service, ports } = unavailableService()
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    expect(service.queueProfile(PLAYER_SOURCE)).toEqual({ identifier: LICENSE_IDENTIFIER, priorities: [] })
  })
})

describe('status', () => {
  it('sums up the switches, the counts, the configuration and the last decisions', () => {
    const { service, ports } = serviceWith([
      recordOf(LICENSE_IDENTIFIER, { priority: 'vip' }),
      recordOf(OTHER_LICENSE),
      recordOf(DISCORD_IDENTIFIER, { allowed: false, priority: 'staff' }),
    ], { whitelistEnabled: true, queueEnabled: true })
    ports.identity.identifiers.set(PLAYER_SOURCE, [OTHER_LICENSE])
    service.checkConnection(PLAYER_SOURCE, 'Sam')
    expect(service.status()).toEqual({
      whitelistEnabled: true,
      total: 2,
      prioritized: 2,
      acceptedKinds: [AcceptedKind.License],
      levels: LEVELS,
      storage: 'ready',
      lastDecisions: [{ kind: AdmissionKind.Admitted, matched: OTHER_LICENSE }],
      pendingWrites: 0,
    })
  })

  it('says the storage is unavailable, with both switches off and no record', () => {
    const { service } = unavailableService()
    expect(service.status()).toMatchObject({ whitelistEnabled: false, total: 0, prioritized: 0, storage: 'unavailable' })
  })
})

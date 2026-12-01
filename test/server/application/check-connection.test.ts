import { describe, expect, it } from 'vitest'
import { AdmissionKind } from '../../../src/server/domain/admission-decision'
import { LINE_WINDOW_MS } from '../../../src/server/domain/repeated-lines'
import { AcceptedKind, PLAYER_NAME_MAX_LENGTH } from '../../../src/shared'
import { DISCORD_IDENTIFIER, LICENSE_IDENTIFIER, LogLineKind, OTHER_LICENSE, PLAYER_SOURCE, START, recordOf } from '../../support/fake-ports'
import { serviceWith, unavailableService } from './service-fixture'

const OTHER_SOURCE = 13

describe('checkConnection', () => {
  it('admits an allowed player, writes one line and keeps no refusal', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER)])
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    const decision = service.checkConnection(PLAYER_SOURCE, 'Sam')
    expect(decision).toEqual({ kind: AdmissionKind.Admitted, matched: LICENSE_IDENTIFIER })
    expect(ports.log.lines).toEqual([{ kind: LogLineKind.Decision, decision, playerName: 'Sam' }])
    expect(service.recentRefusals()).toEqual([])
  })

  it('reads the accepted kinds at each connection', () => {
    const { service, ports } = serviceWith([recordOf(DISCORD_IDENTIFIER)])
    ports.identity.identifiers.set(PLAYER_SOURCE, [DISCORD_IDENTIFIER])
    expect(service.checkConnection(PLAYER_SOURCE, 'Sam').kind).toBe(AdmissionKind.Refused)
    ports.config.accepted = [AcceptedKind.Discord]
    expect(service.checkConnection(PLAYER_SOURCE, 'Sam').kind).toBe(AdmissionKind.Admitted)
  })

  it('lets a bypass player in, even when the state is unavailable', () => {
    const { service, ports } = unavailableService()
    ports.control.bypassing.add(PLAYER_SOURCE)
    expect(service.checkConnection(PLAYER_SOURCE, 'Sam')).toEqual({ kind: AdmissionKind.Bypassed })
    expect(service.checkConnection(OTHER_SOURCE, 'Kim')).toEqual({ kind: AdmissionKind.Unavailable })
  })

  it('keeps a refused player among the recent refusals, under the shown identifier', () => {
    const { service, ports } = serviceWith([])
    ports.identity.identifiers.set(PLAYER_SOURCE, [DISCORD_IDENTIFIER, LICENSE_IDENTIFIER.toUpperCase()])
    expect(service.checkConnection(PLAYER_SOURCE, 'Sam')).toEqual({ kind: AdmissionKind.Refused, shownIdentifier: LICENSE_IDENTIFIER })
    expect(service.recentRefusals()).toEqual([{ identifier: LICENSE_IDENTIFIER, playerName: 'Sam', refusedAt: START }])
  })

  it('keeps no recent refusal for a player without an accepted identifier', () => {
    const { service, ports } = serviceWith([])
    ports.identity.identifiers.set(PLAYER_SOURCE, ['ip:127.0.0.1'])
    expect(service.checkConnection(PLAYER_SOURCE, 'Sam')).toEqual({ kind: AdmissionKind.Refused, shownIdentifier: null })
    expect(service.recentRefusals()).toEqual([])
  })

  it('keeps a name of 300 characters cut to 24, and the view never longer', () => {
    const { service, ports } = serviceWith([])
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    service.checkConnection(PLAYER_SOURCE, 'n'.repeat(300))
    const [refusal] = service.recentRefusals()
    expect(refusal?.playerName).toBe('n'.repeat(PLAYER_NAME_MAX_LENGTH))
  })

  it('forgets a recent refusal after 30 minutes', () => {
    const { service, ports } = serviceWith([])
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    service.checkConnection(PLAYER_SOURCE, 'Sam')
    ports.clock.advance(30 * 60 * 1000)
    expect(service.recentRefusals()).toEqual([])
  })

  it('writes one line for 50 refusals of an identifier in a minute, then ×49 before the next line', () => {
    const { service, ports } = serviceWith([])
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    for (let attempt = 0; attempt < 50; attempt += 1) {
      service.checkConnection(PLAYER_SOURCE, 'Sam')
      ports.clock.advance(1000)
    }
    expect(ports.log.lines).toHaveLength(1)
    ports.clock.advance(LINE_WINDOW_MS)
    service.checkConnection(PLAYER_SOURCE, 'Sam')
    expect(ports.log.lines.slice(1)).toEqual([
      { kind: LogLineKind.RepeatedRefusals, shownIdentifier: LICENSE_IDENTIFIER, count: 49 },
      { kind: LogLineKind.Decision, decision: { kind: AdmissionKind.Refused, shownIdentifier: LICENSE_IDENTIFIER }, playerName: 'Sam' },
    ])
  })

  it('writes a line for each identifier refused in the same minute', () => {
    const { service, ports } = serviceWith([])
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    ports.identity.identifiers.set(OTHER_SOURCE, [OTHER_LICENSE])
    service.checkConnection(PLAYER_SOURCE, 'Sam')
    service.checkConnection(OTHER_SOURCE, 'Kim')
    expect(ports.log.lines.map((line) => line.kind)).toEqual([LogLineKind.Decision, LogLineKind.Decision])
  })

  it('remembers the 5 last decisions for the status, newest first', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER)])
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    for (let attempt = 0; attempt < 6; attempt += 1) service.checkConnection(OTHER_SOURCE, 'Kim')
    service.checkConnection(PLAYER_SOURCE, 'Sam')
    const { lastDecisions } = service.status()
    expect(lastDecisions).toHaveLength(5)
    expect(lastDecisions[0]).toEqual({ kind: AdmissionKind.Admitted, matched: LICENSE_IDENTIFIER })
    expect(lastDecisions[1]).toEqual({ kind: AdmissionKind.Refused, shownIdentifier: null })
  })
})

describe('checkConnection: repeated lines', () => {
  const REFUSED_SAM = { kind: LogLineKind.Decision, decision: { kind: AdmissionKind.Refused, shownIdentifier: LICENSE_IDENTIFIER }, playerName: 'Sam' }

  function refuseFiftyTimes(): ReturnType<typeof serviceWith> {
    const fixture = serviceWith([recordOf(OTHER_LICENSE)])
    fixture.ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    for (let attempt = 0; attempt < 50; attempt += 1) fixture.service.checkConnection(PLAYER_SOURCE, 'Sam')
    fixture.ports.clock.advance(LINE_WINDOW_MS)
    return fixture
  }

  it('writes the ×49 of a closed minute at the next admission, before its line', () => {
    const { service, ports } = refuseFiftyTimes()
    ports.identity.identifiers.set(OTHER_SOURCE, [OTHER_LICENSE])
    service.checkConnection(OTHER_SOURCE, 'Kim')
    expect(ports.log.lines).toEqual([
      REFUSED_SAM,
      { kind: LogLineKind.RepeatedRefusals, shownIdentifier: LICENSE_IDENTIFIER, count: 49 },
      { kind: LogLineKind.Decision, decision: { kind: AdmissionKind.Admitted, matched: OTHER_LICENSE }, playerName: 'Kim' },
    ])
  })

  it('writes the ×49 of a closed minute when the status is read', () => {
    const { service, ports } = refuseFiftyTimes()
    service.status()
    expect(ports.log.lines).toEqual([REFUSED_SAM, { kind: LogLineKind.RepeatedRefusals, shownIdentifier: LICENSE_IDENTIFIER, count: 49 }])
  })

  it('groups the unavailable refusals of a minute, then writes ×49', () => {
    const { service, ports } = unavailableService()
    for (let attempt = 0; attempt < 50; attempt += 1) service.checkConnection(PLAYER_SOURCE, 'Sam')
    ports.clock.advance(LINE_WINDOW_MS)
    service.status()
    expect(ports.log.lines.filter((line) => line.kind !== LogLineKind.StorageFailure)).toEqual([
      { kind: LogLineKind.Decision, decision: { kind: AdmissionKind.Unavailable }, playerName: 'Sam' },
      { kind: LogLineKind.RepeatedUnavailable, count: 49 },
    ])
  })

  it('remembers no decision whose line could not be written', () => {
    const { service, ports } = serviceWith([])
    ports.log.decision = () => { throw new Error('console closed') }
    expect(() => service.checkConnection(PLAYER_SOURCE, 'Sam')).toThrow('console closed')
    expect(service.status().lastDecisions).toEqual([])
  })
})

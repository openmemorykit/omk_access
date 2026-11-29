import { describe, expect, it } from 'vitest'
import { decideAdmission, type AdmissionInput } from '../../../src/server/domain/admission'
import { AdmissionKind } from '../../../src/server/domain/admission-decision'
import { DEFAULT_SETTINGS, UNAVAILABLE_STATE, loadedState } from '../../../src/server/domain/player-record'
import { AcceptedKind } from '../../../src/shared'
import { DISCORD_IDENTIFIER, LICENSE_IDENTIFIER, OTHER_LICENSE, recordOf } from '../../support/fake-ports'

const ENABLED = { whitelistEnabled: true, queueEnabled: false }

function input(overrides: Partial<AdmissionInput>): AdmissionInput {
  return {
    identifiers: [LICENSE_IDENTIFIER],
    bypass: false,
    state: loadedState(ENABLED, [recordOf(LICENSE_IDENTIFIER)]),
    accepted: [AcceptedKind.License],
    ...overrides,
  }
}

describe('decideAdmission', () => {
  it('opens the server when the storage held no settings yet', () => {
    expect(decideAdmission(input({ state: loadedState(DEFAULT_SETTINGS, []) }))).toEqual({ kind: AdmissionKind.Open })
  })

  it('opens the server when the whitelist is disabled, records or not', () => {
    const state = loadedState({ whitelistEnabled: false, queueEnabled: true }, [recordOf(OTHER_LICENSE)])
    expect(decideAdmission(input({ state }))).toEqual({ kind: AdmissionKind.Open })
  })

  it('admits a player with an allowed record and names the matched identifier', () => {
    expect(decideAdmission(input({}))).toEqual({ kind: AdmissionKind.Admitted, matched: LICENSE_IDENTIFIER })
  })

  it('refuses a player whose record has a level but is not allowed', () => {
    const state = loadedState(ENABLED, [recordOf(LICENSE_IDENTIFIER, { allowed: false, priority: 'vip' })])
    expect(decideAdmission(input({ state }))).toEqual({ kind: AdmissionKind.Refused, shownIdentifier: LICENSE_IDENTIFIER })
  })

  it('normalizes an identifier in capitals before looking it up', () => {
    expect(decideAdmission(input({ identifiers: [LICENSE_IDENTIFIER.toUpperCase()] }))).toEqual({ kind: AdmissionKind.Admitted, matched: LICENSE_IDENTIFIER })
  })

  it('refuses an identifier whose kind left the accepted kinds', () => {
    const state = loadedState(ENABLED, [recordOf(DISCORD_IDENTIFIER)])
    const decision = decideAdmission(input({ identifiers: [DISCORD_IDENTIFIER, LICENSE_IDENTIFIER], state }))
    expect(decision).toEqual({ kind: AdmissionKind.Refused, shownIdentifier: LICENSE_IDENTIFIER })
  })

  it('ignores identifiers that fail the format', () => {
    const decision = decideAdmission(input({ identifiers: ['license:short', 'ip:127.0.0.1', LICENSE_IDENTIFIER] }))
    expect(decision).toEqual({ kind: AdmissionKind.Admitted, matched: LICENSE_IDENTIFIER })
  })

  it('lets a bypass player in even with an empty list', () => {
    expect(decideAdmission(input({ bypass: true, state: loadedState(ENABLED, []) }))).toEqual({ kind: AdmissionKind.Bypassed })
  })

  it('answers unavailable when the state is unavailable, and bypassed with the bypass', () => {
    expect(decideAdmission(input({ state: UNAVAILABLE_STATE }))).toEqual({ kind: AdmissionKind.Unavailable })
    expect(decideAdmission(input({ state: UNAVAILABLE_STATE, bypass: true }))).toEqual({ kind: AdmissionKind.Bypassed })
  })

  it('shows the identifier of the first accepted kind, in the order of the accepted kinds', () => {
    const decision = decideAdmission(input({
      identifiers: [DISCORD_IDENTIFIER, OTHER_LICENSE],
      accepted: [AcceptedKind.License, AcceptedKind.Discord],
    }))
    expect(decision).toEqual({ kind: AdmissionKind.Refused, shownIdentifier: OTHER_LICENSE })
  })

  it('shows no identifier when the player has none of an accepted kind', () => {
    const decision = decideAdmission(input({ identifiers: [DISCORD_IDENTIFIER, 'ip:127.0.0.1'] }))
    expect(decision).toEqual({ kind: AdmissionKind.Refused, shownIdentifier: null })
  })
})

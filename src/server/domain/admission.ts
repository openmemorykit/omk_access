import type { AcceptedKind } from '../../shared/accepted-kinds'
import { AdmissionKind, type AdmissionDecision } from './admission-decision'
import { acceptedIdentifiersOf, firstAcceptedIdentifier } from './identifier-format'
import { StateKind, type StoredState } from './player-record'

export interface AdmissionInput {
  readonly identifiers: readonly string[]
  readonly bypass: boolean
  readonly state: StoredState
  readonly accepted: readonly AcceptedKind[]
}

const OPEN: AdmissionDecision = { kind: AdmissionKind.Open }
const BYPASSED: AdmissionDecision = { kind: AdmissionKind.Bypassed }
const UNAVAILABLE: AdmissionDecision = { kind: AdmissionKind.Unavailable }

export function decideAdmission(input: AdmissionInput): AdmissionDecision {
  const { state, bypass, accepted } = input
  if (state.kind === StateKind.Unavailable) return bypass ? BYPASSED : UNAVAILABLE
  if (!state.settings.whitelistEnabled) return OPEN
  const normalized = acceptedIdentifiersOf(input.identifiers, accepted)
  const matched = normalized.find((identifier) => state.records.get(identifier)?.allowed === true)
  if (matched !== undefined) return { kind: AdmissionKind.Admitted, matched }
  if (bypass) return BYPASSED
  return { kind: AdmissionKind.Refused, shownIdentifier: firstAcceptedIdentifier(normalized, accepted) }
}

import { AcceptedKind } from '../../shared/accepted-kinds'
import { EntryError } from '../../shared/access-events'
import { normalizeIdentifier, type IdentifierError } from '../domain/identifier-format'
import { fail, succeed, type Result } from '../domain/results'

const EVERY_KIND_SO_A_RECORD_OF_A_DROPPED_KIND_STAYS_REMOVABLE: readonly AcceptedKind[] = Object.values(AcceptedKind)

export function identifierToCreate(raw: string, accepted: readonly AcceptedKind[]): Result<string, IdentifierError> {
  return normalizeIdentifier(raw, accepted)
}

export function identifierToFind(raw: string): Result<string, typeof EntryError.InvalidFormat> {
  const normalized = normalizeIdentifier(raw, EVERY_KIND_SO_A_RECORD_OF_A_DROPPED_KIND_STAYS_REMOVABLE)
  return normalized.ok ? succeed(normalized.value) : fail(EntryError.InvalidFormat)
}

export function identifierOfAnyKind(raw: string): Result<string, IdentifierError> {
  return normalizeIdentifier(raw, EVERY_KIND_SO_A_RECORD_OF_A_DROPPED_KIND_STAYS_REMOVABLE)
}

export function isAcceptedKindOf(identifier: string, accepted: readonly AcceptedKind[]): boolean {
  return normalizeIdentifier(identifier, accepted).ok
}

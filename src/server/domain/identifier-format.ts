import { AcceptedKind } from '../../shared/accepted-kinds'
import { EntryError } from '../../shared/access-events'
import { fail, succeed, type Result } from './results'

export type IdentifierError = typeof EntryError.InvalidFormat | typeof EntryError.KindNotAccepted

const KIND_SEPARATOR = ':'
const ANY_WHITESPACE = /\s/
const ALL_KINDS: readonly string[] = Object.values(AcceptedKind)

const VALUE_FORMAT_BY_KIND = {
  [AcceptedKind.License]: /^[0-9a-f]{40}$/,
  [AcceptedKind.Discord]: /^[0-9]{17,20}$/,
  [AcceptedKind.Steam]: /^[0-9a-f]{15}$/,
} as const satisfies Record<AcceptedKind, RegExp>

function isKnownKind(kind: string): kind is AcceptedKind {
  return ALL_KINDS.includes(kind)
}

export function normalizeIdentifier(raw: string, accepted: readonly AcceptedKind[]): Result<string, IdentifierError> {
  const lowered = raw.toLowerCase()
  if (ANY_WHITESPACE.test(lowered)) return fail(EntryError.InvalidFormat)
  const separatorIndex = lowered.indexOf(KIND_SEPARATOR)
  if (separatorIndex < 1) return fail(EntryError.InvalidFormat)
  const kind = lowered.slice(0, separatorIndex)
  if (!isKnownKind(kind) || !accepted.includes(kind)) return fail(EntryError.KindNotAccepted)
  const value = lowered.slice(separatorIndex + 1)
  if (!VALUE_FORMAT_BY_KIND[kind].test(value)) return fail(EntryError.InvalidFormat)
  return succeed(lowered)
}

export function acceptedIdentifiersOf(rawIdentifiers: readonly string[], accepted: readonly AcceptedKind[]): readonly string[] {
  return rawIdentifiers.flatMap((raw) => {
    const result = normalizeIdentifier(raw, accepted)
    return result.ok ? [result.value] : []
  })
}

export function firstAcceptedIdentifier(normalized: readonly string[], accepted: readonly AcceptedKind[]): string | null {
  for (const kind of accepted) {
    const found = normalized.find((identifier) => identifier.startsWith(`${kind}${KIND_SEPARATOR}`))
    if (found !== undefined) return found
  }
  return null
}

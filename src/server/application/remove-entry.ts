import { EntryError } from '../../shared/access-events'
import type { RecordView } from '../../shared/access-types'
import { recordViewOf, isKept } from '../domain/player-record'
import { fail, succeed, type Result } from '../domain/results'
import type { AccessContext } from './access-memory'
import { identifierToFind } from './identifier-input'
import { ChangeKind, type Actor } from './ports'
import { storeOrEraseRecord } from './storage-writes'

export type RemoveEntryError = typeof EntryError.InvalidFormat | typeof EntryError.NotFound | typeof EntryError.Unavailable

export interface RemovedEntry {
  readonly identifier: string
  readonly record: RecordView | null
}

export function removeEntry(context: AccessContext, actor: Actor, rawIdentifier: string): Result<RemovedEntry, RemoveEntryError> {
  const identifier = identifierToFind(rawIdentifier)
  if (!identifier.ok) return identifier
  const state = context.memory.loaded()
  if (state === null) return fail(EntryError.Unavailable)
  const existing = state.records.get(identifier.value)
  if (existing?.allowed !== true) return fail(EntryError.NotFound)
  const disallowed = { ...existing, allowed: false }
  if (!storeOrEraseRecord(context, state, disallowed)) return fail(EntryError.Unavailable)
  context.ports.log.change(actor, { kind: ChangeKind.Removed, identifier: identifier.value })
  const record = isKept(disallowed) ? recordViewOf(disallowed, context.ports.identity.connectedIdentifiers()) : null
  return succeed({ identifier: identifier.value, record })
}

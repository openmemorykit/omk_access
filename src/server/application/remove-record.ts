import { EntryError } from '../../shared/access-events'
import { fail, succeed, type Result } from '../domain/results'
import type { AccessContext } from './access-memory'
import { identifierToFind } from './identifier-input'
import { ChangeKind, type Actor } from './ports'
import { eraseRecord } from './storage-writes'

export type RemoveRecordError = typeof EntryError.InvalidFormat | typeof EntryError.NotFound | typeof EntryError.Unavailable

export function removeRecord(context: AccessContext, actor: Actor, rawIdentifier: string): Result<void, RemoveRecordError> {
  const identifier = identifierToFind(rawIdentifier)
  if (!identifier.ok) return identifier
  const state = context.memory.loaded()
  if (state === null) return fail(EntryError.Unavailable)
  if (!state.records.has(identifier.value)) return fail(EntryError.NotFound)
  if (!eraseRecord(context, state, identifier.value)) return fail(EntryError.Unavailable)
  context.ports.log.change(actor, { kind: ChangeKind.RecordRemoved, identifier: identifier.value })
  return succeed(undefined)
}

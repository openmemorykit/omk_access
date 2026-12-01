import { EntryError } from '../../shared/access-events'
import type { RecordView } from '../../shared/access-types'
import { MAX_RECORDS } from '../../shared/limits'
import { normalizeIdentifier } from '../domain/identifier-format'
import { recordViewOf, labelFits, labelOrKept, type LoadedState, type PlayerRecord } from '../domain/player-record'
import { fail, succeed, type Result } from '../domain/results'
import type { AccessContext } from './access-memory'
import { authorOf } from './actor-name'
import { ChangeKind, type Actor } from './ports'
import { storeRecord } from './storage-writes'

function allowedRecord(context: AccessContext, state: LoadedState, actor: Actor, identifier: string, label: string): Result<PlayerRecord, EntryError> {
  const existing = state.records.get(identifier)
  if (existing?.allowed === true) return fail(EntryError.Duplicate)
  if (existing !== undefined) return succeed({ ...existing, allowed: true, label: labelOrKept(existing, label) })
  if (state.records.size >= MAX_RECORDS) return fail(EntryError.Full)
  const addedAt = context.ports.clock.now()
  return succeed({ identifier, label, allowed: true, priority: null, addedBy: authorOf(actor), addedAt })
}

export function addEntry(context: AccessContext, actor: Actor, rawIdentifier: string, label: string): Result<RecordView, EntryError> {
  const identifier = normalizeIdentifier(rawIdentifier, context.ports.config.acceptedKinds())
  if (!identifier.ok) return identifier
  if (!labelFits(label)) return fail(EntryError.LabelTooLong)
  const state = context.memory.loaded()
  if (state === null) return fail(EntryError.Unavailable)
  const record = allowedRecord(context, state, actor, identifier.value, label)
  if (!record.ok) return record
  if (!storeRecord(context, state, record.value)) return fail(EntryError.Unavailable)
  context.ports.log.change(actor, { kind: ChangeKind.Added, identifier: identifier.value })
  return succeed(recordViewOf(record.value, context.ports.identity.connectedIdentifiers()))
}

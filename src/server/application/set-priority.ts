import { EntryError } from '../../shared/access-events'
import type { RecordView } from '../../shared/access-types'
import { MAX_RECORDS } from '../../shared/limits'
import { recordViewOf, isKept, labelFits, labelOrKept, type LoadedState, type PlayerRecord } from '../domain/player-record'
import { isOfAcceptedKind } from '../domain/identifier-format'
import { isConfiguredLevel } from '../domain/priority-levels'
import { fail, succeed, type Result } from '../domain/results'
import type { AccessContext } from './access-memory'
import { authorOf } from './actor-name'
import { identifierOfAnyKind } from './identifier-input'
import { ChangeKind, type Actor } from './ports'
import { storeOrEraseRecord } from './storage-writes'

interface PriorityRequest {
  readonly actor: Actor
  readonly identifier: string
  readonly priority: string | null
  readonly label: string | undefined
}

function newRecord(context: AccessContext, state: LoadedState, request: PriorityRequest, priority: string): Result<PlayerRecord, EntryError> {
  if (!isOfAcceptedKind(request.identifier, context.ports.config.acceptedKinds())) return fail(EntryError.KindNotAccepted)
  if (state.records.size >= MAX_RECORDS) return fail(EntryError.Full)
  const { identifier, label = '', actor } = request
  return succeed({ identifier, label, allowed: false, priority, addedBy: authorOf(actor), addedAt: context.ports.clock.now() })
}

function prioritizedRecord(context: AccessContext, state: LoadedState, request: PriorityRequest): Result<PlayerRecord, EntryError> {
  const existing = state.records.get(request.identifier)
  if (existing !== undefined) return succeed({ ...existing, priority: request.priority, label: labelOrKept(existing, request.label) })
  if (request.priority === null) return fail(EntryError.NotFound)
  return newRecord(context, state, request, request.priority)
}

function isUnchanged(state: LoadedState, record: PlayerRecord): boolean {
  const existing = state.records.get(record.identifier)
  return existing !== undefined && existing.priority === record.priority && existing.label === record.label
}

function requestError(context: AccessContext, priority: string | null, label: string | undefined): EntryError | null {
  if (label !== undefined && !labelFits(label)) return EntryError.LabelTooLong
  if (priority !== null && !isConfiguredLevel(context.ports.config.priorityLevels(), priority)) return EntryError.UnknownLevel
  return null
}

export function setPriority(context: AccessContext, actor: Actor, rawIdentifier: string, priority: string | null, label?: string): Result<RecordView | null, EntryError> {
  const identifier = identifierOfAnyKind(rawIdentifier)
  if (!identifier.ok) return identifier
  const error = requestError(context, priority, label)
  if (error !== null) return fail(error)
  const state = context.memory.loaded()
  if (state === null) return fail(EntryError.Unavailable)
  const record = prioritizedRecord(context, state, { actor, identifier: identifier.value, priority, label })
  if (!record.ok) return record
  if (isUnchanged(state, record.value)) return succeed(recordViewOf(record.value, context.ports.identity.connectedIdentifiers()))
  if (!storeOrEraseRecord(context, state, record.value)) return fail(EntryError.Unavailable)
  context.ports.log.change(actor, { kind: ChangeKind.Priority, identifier: identifier.value, priority })
  return succeed(isKept(record.value) ? recordViewOf(record.value, context.ports.identity.connectedIdentifiers()) : null)
}

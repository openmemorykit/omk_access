import type { AcceptedKind } from '../../shared/accepted-kinds'
import { EntryError } from '../../shared/access-events'
import { isOfAcceptedKind } from '../domain/identifier-format'
import type { LoadedState } from '../domain/player-record'
import { fail, succeed, type Result } from '../domain/results'
import type { AccessContext } from './access-memory'
import { ActorKind, ChangeKind, type Actor } from './ports'
import { storeSettings } from './storage-writes'

export type SetWhitelistEnabledError = typeof EntryError.Empty | typeof EntryError.Unavailable

function hasUsableRecord(state: LoadedState, accepted: readonly AcceptedKind[]): boolean {
  return [...state.records.values()].some((record) => record.allowed && isOfAcceptedKind(record.identifier, accepted))
}

export function setWhitelistEnabled(context: AccessContext, actor: Actor, enabled: boolean): Result<void, SetWhitelistEnabledError> {
  const state = context.memory.loaded()
  if (state === null) return fail(EntryError.Unavailable)
  if (enabled && actor.kind === ActorKind.Player && !hasUsableRecord(state, context.ports.config.acceptedKinds())) return fail(EntryError.Empty)
  if (!storeSettings(context, state, { ...state.settings, whitelistEnabled: enabled })) return fail(EntryError.Unavailable)
  context.ports.log.change(actor, { kind: ChangeKind.WhitelistEnabled, enabled })
  return succeed(undefined)
}

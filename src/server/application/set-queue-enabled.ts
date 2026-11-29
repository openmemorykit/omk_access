import { EntryError } from '../../shared/access-events'
import { fail, succeed, type Result } from '../domain/results'
import type { AccessContext } from './access-memory'
import { ChangeKind, type Actor } from './ports'
import { storeSettings } from './storage-writes'

export function setQueueEnabled(context: AccessContext, actor: Actor, enabled: boolean): Result<void, typeof EntryError.Unavailable> {
  const state = context.memory.loaded()
  if (state === null) return fail(EntryError.Unavailable)
  if (!storeSettings(context, state, { ...state.settings, queueEnabled: enabled })) return fail(EntryError.Unavailable)
  context.ports.log.change(actor, { kind: ChangeKind.QueueEnabled, enabled })
  context.ports.queueSwitch.apply(enabled)
  return succeed(undefined)
}

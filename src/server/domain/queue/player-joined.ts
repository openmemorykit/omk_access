import type { QueueState } from './queue-state'
import { withoutKey } from './readonly-maps'

export function playerJoined(state: QueueState, temporarySource: number): QueueState {
  if (!state.admitting.has(temporarySource)) return state
  return { ...state, admitting: withoutKey(state.admitting, temporarySource) }
}

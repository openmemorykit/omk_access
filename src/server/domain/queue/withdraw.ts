import type { QueueState } from './queue-state'
import { withoutKey } from './readonly-maps'

export function withdraw(state: QueueState, source: number): QueueState {
  const isWaiting = state.waiting.some((player) => player.source === source)
  if (!isWaiting && !state.admitting.has(source)) return state
  return {
    ...state,
    waiting: state.waiting.filter((player) => player.source !== source),
    admitting: withoutKey(state.admitting, source),
  }
}

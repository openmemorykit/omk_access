import type { QueueState } from './queue-state'
import { withEntry } from './readonly-maps'

export function playerLeft(state: QueueState, identifier: string, now: number): QueueState {
  return { ...state, recentlyLeft: withEntry(state.recentlyLeft, identifier, now) }
}

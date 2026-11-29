import { inPassageOrder } from './order'
import type { QueueState, WaitingPlayer } from './queue-state'
import type { PlayerLevel } from './strongest-level'

export function refreshLevels(state: QueueState, levelOf: (player: WaitingPlayer) => PlayerLevel | null): QueueState {
  const waiting = state.waiting.map((player) => {
    const level = levelOf(player)
    return level === null ? player : { ...player, weight: level.weight, levelName: level.levelName }
  })
  return { ...state, waiting: inPassageOrder(waiting) }
}

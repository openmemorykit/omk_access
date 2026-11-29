import { playerJoined } from '../../domain/queue/player-joined'
import type { QueueContext } from './queue-memory'

export function markPlayerJoined(context: QueueContext, temporarySource: number): void {
  context.memory.replaceState(playerJoined(context.memory.state, temporarySource))
}

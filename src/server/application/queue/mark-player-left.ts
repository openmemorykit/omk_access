import { playerLeft } from '../../domain/queue/player-left'
import type { QueueContext } from './queue-memory'

export function markPlayerLeft(context: QueueContext, identifier: string | null): void {
  const { ports, memory } = context
  if (identifier === null || !memory.enabled) return
  memory.replaceState(playerLeft(memory.state, identifier, ports.clock.now()))
}

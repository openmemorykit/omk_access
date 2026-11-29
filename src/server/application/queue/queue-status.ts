import { heldAdmissions } from '../../domain/queue/held-places'
import { currentRoom } from './current-room'
import type { QueueStatus } from './ports'
import type { QueueContext } from './queue-memory'

export function queueStatus(context: QueueContext): QueueStatus {
  const { ports, memory } = context
  const now = ports.clock.now()
  const { capacity, occupied } = currentRoom(ports, memory.state, now)
  return {
    enabled: memory.enabled,
    capacity,
    occupied,
    waiting: memory.state.waiting.length,
    admitting: heldAdmissions(memory.state, now),
    levels: ports.config.levels(),
  }
}

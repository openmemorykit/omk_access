import type { QueueView } from '../../../shared'
import { queuePageOf } from '../../domain/queue/queue-page'
import { currentRoom } from './current-room'
import type { QueueContext } from './queue-memory'

export function viewQueue(context: QueueContext, page: number): QueueView {
  const { ports, memory } = context
  const now = ports.clock.now()
  const { capacity, occupied } = currentRoom(ports, memory.state, now)
  return { enabled: memory.enabled, capacity, occupied, ...queuePageOf(memory.state.waiting, page, now) }
}

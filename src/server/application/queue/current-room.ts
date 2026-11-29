import { capacityOf } from '../../domain/queue/capacity'
import { occupiedPlaces } from '../../domain/queue/held-places'
import type { QueueState, Room } from '../../domain/queue/queue-state'
import type { QueuePorts } from './ports'

export function currentRoom(ports: QueuePorts, state: QueueState, now: number): Room {
  return {
    capacity: capacityOf(ports.capacity.maxClients(), ports.config.slots()),
    occupied: occupiedPlaces(state, ports.capacity.presentPlayers(), now),
  }
}

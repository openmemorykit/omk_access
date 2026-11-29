import { QUEUE_UPDATE_MS } from '../../../shared'
import { joinQueue } from './join-queue'
import { markPlayerJoined } from './mark-player-joined'
import { markPlayerLeft } from './mark-player-left'
import type { QueuePorts, QueueService } from './ports'
import { QueueMemory, type QueueContext } from './queue-memory'
import { queueStatus } from './queue-status'
import { setQueueEnabled } from './set-queue-enabled'
import { stopQueue } from './stop-queue'
import { tickQueue } from './tick-queue'
import { viewQueue } from './view-queue'
import { withdrawFromQueue } from './withdraw-from-queue'

export function createQueueService(ports: QueuePorts): QueueService {
  const context: QueueContext = { ports, memory: new QueueMemory() }
  const onTick = (): void => { tickQueue(context) }
  const service: QueueService = {
    join: (source, entrant, deferral) => joinQueue(context, source, entrant, deferral),
    onTick,
    playerJoined: (temporarySource) => { markPlayerJoined(context, temporarySource) },
    playerLeft: (identifier) => { markPlayerLeft(context, identifier) },
    withdraw: (source) => { withdrawFromQueue(context, source) },
    setEnabled: (enabled) => { setQueueEnabled(context, enabled) },
    stop: () => { stopQueue(context) },
    view: (page) => viewQueue(context, page),
    status: () => queueStatus(context),
  }
  ports.ticker.every(QUEUE_UPDATE_MS, onTick)
  return service
}

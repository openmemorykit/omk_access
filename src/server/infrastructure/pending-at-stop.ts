import type { AccessLog, WriteBacklog } from '../application/ports'
import { FivemEvent } from './fivem-events'

export function reportPendingWritesAtStop(backlog: WriteBacklog, log: Pick<AccessLog, 'storagePendingAtStop'>): void {
  on(FivemEvent.ResourceStop, (stoppedResource: unknown) => {
    if (stoppedResource !== GetCurrentResourceName()) return
    const count = backlog.pendingWrites()
    if (count > 0) log.storagePendingAtStop(count)
  })
}

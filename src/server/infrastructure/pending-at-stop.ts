import type { AccessLog, WriteBacklog } from '../application/ports'

const RESOURCE_STOP_EVENT = 'onResourceStop'

export function reportPendingWritesAtStop(backlog: WriteBacklog, log: Pick<AccessLog, 'storagePendingAtStop'>): void {
  on(RESOURCE_STOP_EVENT, (stoppedResource: unknown) => {
    if (stoppedResource !== GetCurrentResourceName()) return
    const count = backlog.pendingWrites()
    if (count > 0) log.storagePendingAtStop(count)
  })
}

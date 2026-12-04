import { NO_PENDING_WRITES, type AccessRepository, type WriteBacklog } from '../application/ports'

export function refusedRepository(error: Error): AccessRepository & WriteBacklog {
  const refuse = (): never => { throw error }
  return { load: refuse, saveRecord: refuse, deleteRecord: refuse, saveSettings: refuse, pendingWrites: () => NO_PENDING_WRITES }
}

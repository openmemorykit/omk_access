import { NO_PENDING_WRITES, type AccessRepository, type WriteBacklog } from '../application/ports'
import type { StartState, StartStateHolder } from './start-state'

export function refusedRepository(error: Error, startState: StartState): AccessRepository & WriteBacklog & StartStateHolder {
  const refuse = (): never => { throw error }
  return { load: refuse, saveRecord: refuse, deleteRecord: refuse, saveSettings: refuse, pendingWrites: () => NO_PENDING_WRITES, startState }
}

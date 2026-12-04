import type { EntryError } from '../../shared/access-events'
import type { RecordView, ListPageData, PriorityLevel, PriorityPageData, RefusalView } from '../../shared/access-types'
import type { AdmissionDecision } from '../domain/admission-decision'
import type { Result } from '../domain/results'
import { AccessMemory, type AccessContext } from './access-memory'
import { accessStatus } from './access-status'
import { addEntry } from './add-entry'
import { checkConnection } from './check-connection'
import { loadState } from './load-state'
import { queueProfile, type QueueProfile } from './queue-profile'
import { listPage } from './list-page'
import { priorityPage } from './priority-page'
import { recentRefusals } from './recent-refusals'
import { removeEntry, type RemovedEntry, type RemoveEntryError } from './remove-entry'
import { removeRecord, type RemoveRecordError } from './remove-record'
import { setPriority } from './set-priority'
import { setQueueEnabled } from './set-queue-enabled'
import { setWhitelistEnabled, type SetWhitelistEnabledError } from './set-whitelist-enabled'
import type { AccessPorts, Actor, StatusView } from './ports'

export interface AccessService {
  checkConnection(source: number, playerName: string): AdmissionDecision
  addEntry(actor: Actor, identifier: string, label: string): Result<RecordView, EntryError>
  removeEntry(actor: Actor, identifier: string): Result<RemovedEntry, RemoveEntryError>
  removeRecord(actor: Actor, identifier: string): Result<void, RemoveRecordError>
  listPage(page: number): Result<ListPageData, typeof EntryError.Unavailable>
  setWhitelistEnabled(actor: Actor, enabled: boolean): Result<void, SetWhitelistEnabledError>
  recentRefusals(): readonly RefusalView[]
  priorityPage(page: number): PriorityPageData
  setPriority(actor: Actor, identifier: string, priority: string | null, label?: string): Result<RecordView | null, EntryError>
  setQueueEnabled(actor: Actor, enabled: boolean): Result<void, typeof EntryError.Unavailable>
  queueProfile(source: number): QueueProfile
  levels(): readonly PriorityLevel[]
  status(): StatusView
}

export function createAccessService(ports: AccessPorts): AccessService {
  const context: AccessContext = { ports, memory: new AccessMemory(loadState(ports)) }
  return {
    checkConnection: (source, playerName) => checkConnection(context, source, playerName),
    addEntry: (actor, identifier, label) => addEntry(context, actor, identifier, label),
    removeEntry: (actor, identifier) => removeEntry(context, actor, identifier),
    removeRecord: (actor, identifier) => removeRecord(context, actor, identifier),
    listPage: (page) => listPage(context, page),
    setWhitelistEnabled: (actor, enabled) => setWhitelistEnabled(context, actor, enabled),
    recentRefusals: () => recentRefusals(context),
    priorityPage: (page) => priorityPage(context, page),
    setPriority: (actor, identifier, priority, label) => setPriority(context, actor, identifier, priority, label),
    setQueueEnabled: (actor, enabled) => setQueueEnabled(context, actor, enabled),
    queueProfile: (source) => queueProfile(context, source),
    levels: () => ports.config.priorityLevels(),
    status: () => accessStatus(context),
  }
}

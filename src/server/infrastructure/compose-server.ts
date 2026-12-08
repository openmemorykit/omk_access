import { printable, type ConvarSource, type KvpStore, type ServerEventTransport } from '@openmemorykit/core/shared'
import { createAccessService, type AccessService } from '../application/access-service'
import { startAdminStatusSignals } from './admin-status-signal'
import type { Clock } from '../application/ports'
import type { AccessLog, ConvarChangeWatch, HttpGet, PlayerIdentity, SqlClient, Timer, Translate } from '../application/ports'
import { createQueueService } from '../application/queue/create-queue-service'
import type { QueueService, Ticker } from '../application/queue/ports'
import { createConfig, readLocale } from './config'
import { createConnectionGate, type GateServices } from './connection-gate'
import { errorText } from './error-text'
import { registerAccessCommand } from './console-command'
import { createAccessLog, createConfigWarnings, createQueueLog } from './console-log'
import type { Print } from './line-writer'
import { Locale } from './locale'
import { createPlayerIdentity } from './player-identity'
import { createRequestChannel } from './request-channel'
import { createServerCapacity } from './server-capacity'
import { createRefusalText, createTranslate } from './translate'
import type { Config } from './config'
import { openRepository, type StorageRepository } from './open-repository'
import { reportPendingWritesAtStop } from './pending-at-stop'
import type { StorageCommand } from './storage-command'
import { copyKvpToMysql } from './storage-copy'
import { createStorageFreeze, freezableRepository } from './storage-freeze'
import { createPendingCommand } from './pending-command'
import type { StorageKind } from './storage-kind'
import { composeFramework, type FrameworkParts } from './compose-framework'
import { composeLevels, type LevelParts } from './compose-levels'
import { watchKvpKeys } from './kvp-key-watch'

export interface ServerAdapters {
  readonly convars: ConvarSource
  readonly store: KvpStore
  readonly sql: SqlClient
  readonly transport: ServerEventTransport
  readonly ticker: Ticker
  readonly timer: Timer
  readonly clock: Clock
  readonly http: HttpGet
  readonly convarChanges: ConvarChangeWatch
}

export interface ServerCompositionParts {
  readonly print: Print
  readonly createAdapters: () => ServerAdapters
}

export const COMPOSITION_FAILED_LINE = 'server composition failed, connections are refused until the resource restarts'
const ERROR_MAX_LENGTH = 200
const NOT_COMPOSED = 'the access service is not composed yet'

interface CompositionBase {
  readonly translate: Translate
  readonly config: Config
  readonly log: AccessLog
  readonly storageKind: StorageKind
}

function prepareComposition({ convars, clock }: ServerAdapters, print: Print): CompositionBase {
  const locale = readLocale(convars, createConfigWarnings(print, createTranslate(Locale.English)))
  const translate = createTranslate(locale)
  const config = createConfig(convars, createConfigWarnings(print, translate))
  return { translate, config, log: createAccessLog(print, translate, clock), storageKind: config.storageKind() }
}

interface StorageParts {
  readonly repository: StorageRepository
  readonly command: StorageCommand
}

function storagePartsOf({ sql, store }: ServerAdapters, { storageKind, log }: CompositionBase, opened: StorageRepository): StorageParts {
  const freeze = createStorageFreeze()
  reportPendingWritesAtStop(opened, log)
  return {
    repository: freezableRepository(opened, freeze),
    command: {
      kind: storageKind,
      copy: (actor) => copyKvpToMysql({ kind: storageKind, sql, store, freeze }, actor),
      pending: createPendingCommand({ startState: opened.startState, store, sql }),
    },
  }
}

interface BuiltServices {
  readonly services: GateServices
  readonly identity: PlayerIdentity
}

function buildServicesAndRegisterAdministration(adapters: ServerAdapters, base: CompositionBase, storage: StorageParts, print: Print, framework: FrameworkParts & LevelParts): BuiltServices {
  const { transport, ticker, clock } = adapters
  const { translate, config } = base
  const refusalText = createRefusalText(translate, () => config.contactLine())
  const identity = createPlayerIdentity()
  const { control } = framework
  let composedAccess: AccessService | null = null
  const accessOnceComposed = (): AccessService => {
    if (composedAccess === null) throw new Error(NOT_COMPOSED)
    return composedAccess
  }
  const queue: QueueService = createQueueService({
    capacity: createServerCapacity({ print, translate, clock }),
    clock,
    ticker,
    config,
    recheck: { recheck: (source) => accessOnceComposed().checkConnection(source, identity.nameOf(source)), refusalText },
    log: createQueueLog(print, translate),
    translate,
    priorities: { prioritiesOf: (source) => accessOnceComposed().queueProfile(source).priorities },
  })
  composedAccess = createAccessService({
    repository: storage.repository,
    identity,
    control,
    config,
    queueSwitch: { apply: (enabled) => { queue.setEnabled(enabled) } },
    log: base.log,
    clock,
    writeBacklog: storage.repository,
    groupLevels: framework.groups,
  })
  registerAccessCommand({ access: composedAccess, queue, identity, translate, storage: storage.command, discord: framework.discord })
  createRequestChannel({ access: composedAccess, queue, control, identity, transport, clock, translate, print })
  const services = { access: composedAccess, queue, refusalText, translate, groups: framework.lookup(identity, () => queue.status().enabled) }
  return { services, identity }
}

function startSignalsWithoutUndoingComposition({ transport, clock, timer, convarChanges }: ServerAdapters, base: CompositionBase, identity: PlayerIdentity): void {
  try {
    startAdminStatusSignals({ transport, identity, clock, timer, convarChanges, onConvarWatchUnavailable: (error) => { base.log.convarWatchUnavailable(error) } })
  } catch (error) {
    base.log.adminStatusSignalFailed(error)
  }
}

export function composeServer({ print, createAdapters }: ServerCompositionParts): void {
  let composed: GateServices | null = null
  createConnectionGate(() => composed, print)
  const fail = (error: unknown): void => { print(`${COMPOSITION_FAILED_LINE}: ${printable(errorText(error), ERROR_MAX_LENGTH)}`) }
  try {
    const createdAdapters = createAdapters()
    const base = prepareComposition(createdAdapters, print)
    const watchedAdapters = { ...createdAdapters, store: watchKvpKeys(createdAdapters.store, (prefix) => { base.log.storageKeysMaybeCut(prefix) }) }
    const lines = { print, translate: base.translate, levels: () => base.config.priorityLevels() }
    const framework = composeFramework(watchedAdapters, lines)
    const frameworkReadBeforeTheStorageWait = { ...framework, ...composeLevels(watchedAdapters, lines, framework.groupLevelOf) }
    void openRepository(base.storageKind, watchedAdapters, base.log)
      .then((opened) => {
        const built = buildServicesAndRegisterAdministration(watchedAdapters, base, storagePartsOf(watchedAdapters, base, opened), print, frameworkReadBeforeTheStorageWait)
        composed = built.services
        startSignalsWithoutUndoingComposition(watchedAdapters, base, built.identity)
      })
      .catch(fail)
  } catch (error) {
    fail(error)
  }
}

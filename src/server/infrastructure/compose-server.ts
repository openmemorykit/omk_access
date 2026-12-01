import type { ConvarSource, ServerEventTransport } from '@openmemorykit/core/shared'
import type { KvpStore } from '@openmemorykit/core/shared'
import { createAccessService, type AccessService } from '../application/access-service'
import type { Clock } from '../application/ports'
import type { SqlClient, Timer } from '../application/ports'
import { createQueueService } from '../application/queue/create-queue-service'
import type { QueueService, Ticker } from '../application/queue/ports'
import { createConfig, readLocale } from './config'
import { createConnectionGate, type GateServices } from './connection-gate'
import { errorText } from './error-text'
import { registerAccessCommand } from './console-command'
import { createAccessLog, createConfigWarnings, createQueueLog } from './console-log'
import type { Print } from './line-writer'
import { Locale } from './locale'
import { createKvpAccessRepository } from './kvp-repository'
import { createPlayerIdentity } from './player-identity'
import { createRequestChannel } from './request-channel'
import { printableText } from './safe-printable'
import { createServerCapacity } from './server-capacity'
import { createRefusalText, createTranslate } from './translate'
import { composeFramework } from './compose-framework'

export interface ServerAdapters {
  readonly convars: ConvarSource
  readonly store: KvpStore
  readonly sql: SqlClient
  readonly transport: ServerEventTransport
  readonly ticker: Ticker
  readonly timer: Timer
  readonly clock: Clock
}

export interface ServerCompositionParts {
  readonly print: Print
  readonly createAdapters: () => ServerAdapters
}

export const COMPOSITION_FAILED_LINE = 'server composition failed, connections are refused until the resource restarts'
const ERROR_MAX_LENGTH = 200
const NOT_COMPOSED = 'the access service is not composed yet'

function buildServicesAndRegisterAdministration(adapters: ServerAdapters, print: Print): GateServices {
  const { convars, store, transport, ticker, clock } = adapters
  const locale = readLocale(convars, createConfigWarnings(print, createTranslate(Locale.English)))
  const translate = createTranslate(locale)
  const config = createConfig(convars, createConfigWarnings(print, translate))
  const refusalText = createRefusalText(translate, () => config.contactLine())
  const identity = createPlayerIdentity()
  const framework = composeFramework(adapters, { print, translate, levels: () => config.priorityLevels() })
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
    repository: createKvpAccessRepository(store),
    identity,
    control,
    config,
    queueSwitch: { apply: (enabled) => { queue.setEnabled(enabled) } },
    log: createAccessLog(print, translate),
    clock,
    groupLevels: framework.groups,
  })
  registerAccessCommand({ access: composedAccess, queue, identity, translate })
  createRequestChannel({ access: composedAccess, queue, control, identity, transport, clock, translate, print })
  return { access: composedAccess, queue, refusalText, translate, groups: framework.lookup(identity, () => queue.status().enabled) }
}

export function composeServer({ print, createAdapters }: ServerCompositionParts): void {
  let composed: GateServices | null = null
  createConnectionGate(() => composed, print)
  try {
    composed = buildServicesAndRegisterAdministration(createAdapters(), print)
  } catch (error) {
    print(`${COMPOSITION_FAILED_LINE}: ${printableText(errorText(error), ERROR_MAX_LENGTH)}`)
  }
}

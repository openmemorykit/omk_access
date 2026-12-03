import type { ClientEvents, ConvarSource } from '@openmemorykit/core/shared'
import type { UiClient } from '@openmemorykit/ui/sdk/core'
import { createAccessClient } from '../application/access-client'
import type { RadialState } from '../application/admin-status'
import { startAdministration } from '../application/administration-start'
import { errorText } from '../application/error-text'
import type { ClientLog } from '../application/ports'
import type { ACCESS_EVENT_SCHEMAS } from '../../shared'
import { createAccessServer, type RequestTimer } from './access-server'
import { createAdminStatusStaleSource } from './admin-status-signal'
import { createAccessUi } from './access-ui'
import { createClientTranslate } from './client-translate'
import { createKitReadySource, isKitMissing, type KitNatives } from './kit-link'

export interface AccessClientStartParts {
  readonly createUi: () => UiClient
  readonly events: ClientEvents<typeof ACCESS_EVENT_SCHEMAS>
  readonly timer: RequestTimer
  readonly convars: ConvarSource
  readonly kit: KitNatives
  readonly log: ClientLog
}

const KIT_MISSING_LINE = 'the kit resource is missing: the administration screens are off, use the console commands'
export const ACCESS_CLIENT_START_FAILED_LINE = 'the access client could not start: the administration screens are off, use the console commands'

export async function startAccessClient(parts: AccessClientStartParts): Promise<RadialState | null> {
  try {
    return await startAdministrationWithKit(parts)
  } catch (error) {
    parts.log.warn(`${ACCESS_CLIENT_START_FAILED_LINE}: ${errorText(error)}`)
    return null
  }
}

async function startAdministrationWithKit({ createUi, events, timer, convars, kit, log }: AccessClientStartParts): Promise<RadialState | null> {
  if (isKitMissing(kit)) {
    log.warn(KIT_MISSING_LINE)
    return null
  }
  const client = createAccessClient({
    ui: createAccessUi(createUi()),
    server: createAccessServer({ events, timer }),
    translate: createClientTranslate(convars, log),
    log,
  })
  return startAdministration(client, { kit: createKitReadySource(kit), stale: createAdminStatusStaleSource(events) }, log)
}

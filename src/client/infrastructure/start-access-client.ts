import type { ClientEvents, ConvarSource } from '@openmemorykit/core/shared'
import type { UiClient } from '@openmemorykit/ui/sdk/core'
import { createAccessClient } from '../application/access-client'
import type { RadialState } from '../application/admin-status'
import { startAdministration } from '../application/administration-start'
import type { AccessLog } from '../application/ports'
import type { ACCESS_EVENT_SCHEMAS } from '../../shared'
import { createAccessServer, type RequestTimer } from './access-server'
import { createAccessUi } from './access-ui'
import { createClientTranslate } from './client-translate'
import { createKitReadySource, isKitMissing, type KitNatives } from './kit-link'

export interface AccessClientStartParts {
  readonly createUi: () => UiClient
  readonly events: ClientEvents<typeof ACCESS_EVENT_SCHEMAS>
  readonly timer: RequestTimer
  readonly convars: ConvarSource
  readonly kit: KitNatives
  readonly log: AccessLog
}

const KIT_MISSING_LINE = 'the kit resource is missing: the administration screens are off, use the console commands'

export async function startAccessClient({ createUi, events, timer, convars, kit, log }: AccessClientStartParts): Promise<RadialState | null> {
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
  return startAdministration(client, createKitReadySource(kit))
}

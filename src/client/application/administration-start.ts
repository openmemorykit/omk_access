import { RadialState } from './admin-status'
import type { AccessClient } from './access-client'
import { errorText } from './error-text'
import type { AccessLog } from './ports'

export interface KitReadySource {
  onReady(listener: () => void): void
}

export const ADMINISTRATION_RETRY_FAILED_LINE = 'the administration retry after the kit became ready failed'

const RETRIED_STATES: readonly RadialState[] = [RadialState.Refused, RadialState.Unanswered]

export async function startAdministration(client: Pick<AccessClient, 'start'>, kit: KitReadySource, log: AccessLog): Promise<RadialState> {
  let lastState: RadialState = RadialState.Unanswered
  let running = false

  async function attempt(): Promise<RadialState> {
    running = true
    try {
      lastState = await client.start()
      return lastState
    } finally {
      running = false
    }
  }

  kit.onReady(() => {
    if (!running && RETRIED_STATES.includes(lastState)) {
      attempt().catch((error: unknown) => log.warn(`${ADMINISTRATION_RETRY_FAILED_LINE}: ${errorText(error)}`))
    }
  })
  return attempt()
}

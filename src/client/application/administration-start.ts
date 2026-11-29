import { RadialState } from './admin-status'
import type { AccessClient } from './access-client'

export interface KitReadySource {
  onReady(listener: () => void): void
}

const RETRIED_STATES: readonly RadialState[] = [RadialState.Refused, RadialState.Unanswered]

export async function startAdministration(client: Pick<AccessClient, 'start'>, kit: KitReadySource): Promise<RadialState> {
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
    if (!running && RETRIED_STATES.includes(lastState)) void attempt()
  })
  return attempt()
}

import { RadialState } from './admin-status'
import type { AccessClient } from './access-client'
import { errorText } from './error-text'
import type { AccessLog } from './ports'

export interface KitReadySource {
  onReady(listener: () => void): void
}

export const ADMINISTRATION_RETRY_FAILED_LINE = 'the administration retry after the kit became ready failed'

const STATES_A_READY_KIT_CAN_CHANGE: readonly RadialState[] = [RadialState.Refused, RadialState.Unanswered]

export async function startAdministration(client: Pick<AccessClient, 'start'>, kit: KitReadySource, log: AccessLog): Promise<RadialState> {
  let lastState: RadialState = RadialState.Unanswered
  let attemptInProgress = false
  let readyDuringTheAttempt = false

  async function attempt(): Promise<RadialState> {
    attemptInProgress = true
    try {
      lastState = await client.start()
      return lastState
    } finally {
      attemptInProgress = false
      if (readyDuringTheAttempt) {
        readyDuringTheAttempt = false
        retryWhenTheReadyKitCanChangeTheState()
      }
    }
  }

  function retryWhenTheReadyKitCanChangeTheState(): void {
    if (attemptInProgress) {
      readyDuringTheAttempt = true
      return
    }
    if (!STATES_A_READY_KIT_CAN_CHANGE.includes(lastState)) return
    attempt().catch((error: unknown) => log.warn(`${ADMINISTRATION_RETRY_FAILED_LINE}: ${errorText(error)}`))
  }

  kit.onReady(retryWhenTheReadyKitCanChangeTheState)
  const firstAttemptStartedAfterListening = attempt()
  return firstAttemptStartedAfterListening
}

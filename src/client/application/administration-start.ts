import { RadialState } from './admin-status'
import type { AccessClient } from './access-client'
import { errorText } from './error-text'
import type { ClientLog } from './ports'

export interface KitReadySource {
  onReady(listener: () => void): void
}

export interface AdminStatusStaleSource {
  onStale(listener: () => void): void
}

export interface AdministrationSignals {
  readonly kit: KitReadySource
  readonly stale: AdminStatusStaleSource
}

export const ADMINISTRATION_RETRY_FAILED_LINE = 'the administration retry after the kit became ready failed'
export const ADMIN_STATUS_REFRESH_FAILED_LINE = 'the admin status request after the server signal failed'

const STATES_A_READY_KIT_CAN_CHANGE: readonly RadialState[] = [RadialState.Refused, RadialState.Unanswered]

class AdministrationAttempts {
  private lastState: RadialState = RadialState.Unanswered
  private attemptInProgress = false
  private kitReadyDuringTheAttempt = false
  private staleDuringTheAttempt = false

  constructor(
    private readonly client: Pick<AccessClient, 'start'>,
    private readonly log: ClientLog,
  ) {}

  async attempt(): Promise<RadialState> {
    this.attemptInProgress = true
    try {
      this.lastState = await this.client.start(() => this.staleDuringTheAttempt)
      return this.lastState
    } finally {
      this.attemptInProgress = false
      this.followUpWhatArrivedDuringTheAttempt()
    }
  }

  kitBecameReady(): void {
    if (this.attemptInProgress) {
      this.kitReadyDuringTheAttempt = true
      return
    }
    if (STATES_A_READY_KIT_CAN_CHANGE.includes(this.lastState)) this.attemptInBackground(ADMINISTRATION_RETRY_FAILED_LINE)
  }

  statusBecameStale(): void {
    if (this.attemptInProgress) {
      this.staleDuringTheAttempt = true
      return
    }
    this.attemptInBackground(ADMIN_STATUS_REFRESH_FAILED_LINE)
  }

  private followUpWhatArrivedDuringTheAttempt(): void {
    const stale = this.staleDuringTheAttempt
    const kitReady = this.kitReadyDuringTheAttempt
    this.staleDuringTheAttempt = false
    this.kitReadyDuringTheAttempt = false
    if (stale) this.statusBecameStale()
    else if (kitReady) this.kitBecameReady()
  }

  private attemptInBackground(failedLine: string): void {
    this.attempt().catch((error: unknown) => this.log.warn(`${failedLine}: ${errorText(error)}`))
  }
}

export async function startAdministration(client: Pick<AccessClient, 'start'>, { kit, stale }: AdministrationSignals, log: ClientLog): Promise<RadialState> {
  const attempts = new AdministrationAttempts(client, log)
  kit.onReady(() => attempts.kitBecameReady())
  stale.onStale(() => attempts.statusBecameStale())
  const firstAttemptStartedAfterListening = attempts.attempt()
  return firstAttemptStartedAfterListening
}

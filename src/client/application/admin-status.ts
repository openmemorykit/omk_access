import { RequestKind } from '../../shared'
import type { AccessRadialEntry } from './access-radial'
import type { AccessSession } from './access-session'
import { AnswerOutcome, type ClientLog, type AccessServer } from './ports'

export const RadialState = { Added: 'added', Refused: 'refused', NotAdmin: 'notAdmin', Unanswered: 'unanswered' } as const
export type RadialState = (typeof RadialState)[keyof typeof RadialState]

export type NewerRequestFollows = () => boolean

const NO_NEWER_REQUEST: NewerRequestFollows = () => false

export interface AdminStatusParts {
  readonly server: AccessServer
  readonly radial: Pick<AccessRadialEntry, 'add' | 'remove'>
  readonly session: Pick<AccessSession, 'closeEverything'>
  readonly log: ClientLog
}

export class AdminStatus {
  private lastState: RadialState = RadialState.Unanswered

  constructor(private readonly parts: AdminStatusParts) {}

  async start(newerRequestFollows: NewerRequestFollows = NO_NEWER_REQUEST): Promise<RadialState> {
    const { server, radial, log } = this.parts
    const answer = await server.request<typeof RequestKind.AdminStatus>({ kind: RequestKind.AdminStatus })
    if (answer.outcome === AnswerOutcome.Forbidden) return this.notAdmin()
    if (answer.outcome !== AnswerOutcome.Done || answer.data.kind !== RequestKind.AdminStatus) {
      if (!newerRequestFollows()) log.warn(`admin status unavailable: ${answer.outcome}`)
      return RadialState.Unanswered
    }
    if (!answer.data.admin) return this.notAdmin()
    return this.remembered(radial.add() ? RadialState.Added : RadialState.Refused)
  }

  forbidden(): void {
    this.parts.session.closeEverything()
    this.parts.radial.remove()
    this.remembered(RadialState.NotAdmin)
  }

  private notAdmin(): RadialState {
    if (this.lastState === RadialState.Added) this.parts.session.closeEverything()
    this.parts.radial.remove()
    return this.remembered(RadialState.NotAdmin)
  }

  private remembered(state: RadialState): RadialState {
    this.lastState = state
    return state
  }
}

import { RequestKind } from '../../shared'
import type { AccessRadialEntry } from './access-radial'
import { AnswerOutcome, type ClientLog, type AccessServer } from './ports'

export const RadialState = { Added: 'added', Refused: 'refused', NotAdmin: 'notAdmin', Unanswered: 'unanswered' } as const
export type RadialState = (typeof RadialState)[keyof typeof RadialState]

export interface AdminStatusParts {
  readonly server: AccessServer
  readonly radial: Pick<AccessRadialEntry, 'add' | 'remove'>
  readonly log: ClientLog
}

export class AdminStatus {
  constructor(private readonly parts: AdminStatusParts) {}

  async start(): Promise<RadialState> {
    const { server, radial, log } = this.parts
    const answer = await server.request<typeof RequestKind.AdminStatus>({ kind: RequestKind.AdminStatus })
    if (answer.outcome === AnswerOutcome.Forbidden) return this.notAdmin()
    if (answer.outcome !== AnswerOutcome.Done || answer.data.kind !== RequestKind.AdminStatus) {
      log.warn(`admin status unavailable: ${answer.outcome}`)
      return RadialState.Unanswered
    }
    if (!answer.data.admin) return this.notAdmin()
    return radial.add() ? RadialState.Added : RadialState.Refused
  }

  private notAdmin(): RadialState {
    this.parts.radial.remove()
    return RadialState.NotAdmin
  }
}

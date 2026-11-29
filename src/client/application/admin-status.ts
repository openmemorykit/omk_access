import { RequestKind } from '../../shared'
import type { AccessRadialEntry } from './access-radial'
import { AnswerOutcome, type AccessLog, type AccessServer } from './ports'

export interface AdminStatusParts {
  readonly server: AccessServer
  readonly radial: Pick<AccessRadialEntry, 'add'>
  readonly log: AccessLog
}

export class AdminStatus {
  constructor(private readonly parts: AdminStatusParts) {}

  async start(): Promise<void> {
    const { server, radial, log } = this.parts
    const answer = await server.request<typeof RequestKind.AdminStatus>({ kind: RequestKind.AdminStatus })
    if (answer.outcome !== AnswerOutcome.Done) log.warn(`admin status unavailable: ${answer.outcome}`)
    else if (answer.data.kind === RequestKind.AdminStatus && answer.data.admin) radial.add()
  }
}

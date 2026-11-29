import { NotificationTone } from '@openmemorykit/ui/contract'
import type { AccessResponse, EntryError, MessageKey, RequestKind, RequestOf, ResponseData } from '../../shared'
import { EntryErrorKey } from '../domain/entry-errors'
import type { Notifier } from './notifier'
import { AnswerOutcome, type AccessServer, type TimeoutAnswer } from './ports'

export type DataOf<Kind extends RequestKind> = Extract<ResponseData, { readonly kind: Kind }>
export type RequestBody<Kind extends RequestKind> = Omit<RequestOf<Kind>, 'requestId'>

export const GatewayStatus = { Data: 'data', Rejected: 'rejected', Failed: 'failed', Closed: 'closed' } as const

export interface DataReply<Kind extends RequestKind> {
  readonly status: typeof GatewayStatus.Data
  readonly data: DataOf<Kind>
}

export interface RejectedReply {
  readonly status: typeof GatewayStatus.Rejected
  readonly error: EntryError
}

export interface FailedReply {
  readonly status: typeof GatewayStatus.Failed
  readonly notice: MessageKey
}

export interface ClosedReply {
  readonly status: typeof GatewayStatus.Closed
}

export type GatewayReply<Kind extends RequestKind> = DataReply<Kind> | RejectedReply | FailedReply | ClosedReply

export interface AccessGateway {
  call<Kind extends RequestKind>(request: RequestBody<Kind>): Promise<GatewayReply<Kind>>
  callReportingFailures<Kind extends RequestKind>(request: RequestBody<Kind>): Promise<DataReply<Kind> | RejectedReply | undefined>
  callForData<Kind extends RequestKind>(request: RequestBody<Kind>): Promise<DataOf<Kind> | undefined>
  onForbidden(listener: () => void): void
}

const failed = (notice: MessageKey): FailedReply => ({ status: GatewayStatus.Failed, notice })

function classify<Kind extends RequestKind>(kind: RequestKind, answer: AccessResponse | TimeoutAnswer): GatewayReply<Kind> {
  switch (answer.outcome) {
    case AnswerOutcome.Done:
      return answer.data.kind === kind ? { status: GatewayStatus.Data, data: answer.data as DataOf<Kind> } : failed('ui.notify.failed')
    case AnswerOutcome.Rejected:
      return { status: GatewayStatus.Rejected, error: answer.error }
    case AnswerOutcome.Forbidden:
      return { status: GatewayStatus.Closed }
    case AnswerOutcome.Throttled:
      return failed('ui.notify.throttled')
    case AnswerOutcome.Timeout:
      return failed('ui.notify.unreachable')
  }
}

export function createAccessGateway(server: AccessServer, notifier: Notifier): AccessGateway {
  const forbiddenListeners: (() => void)[] = []

  async function call<Kind extends RequestKind>(request: RequestBody<Kind>): Promise<GatewayReply<Kind>> {
    const reply = classify<Kind>(request.kind, await server.request<Kind>(request))
    if (reply.status === GatewayStatus.Closed) forbiddenListeners.forEach((listener) => listener())
    return reply
  }

  async function callReportingFailures<Kind extends RequestKind>(request: RequestBody<Kind>): Promise<DataReply<Kind> | RejectedReply | undefined> {
    const reply = await call<Kind>(request)
    if (reply.status === GatewayStatus.Failed) notifier.say(NotificationTone.Warning, reply.notice)
    return reply.status === GatewayStatus.Data || reply.status === GatewayStatus.Rejected ? reply : undefined
  }

  async function callForData<Kind extends RequestKind>(request: RequestBody<Kind>): Promise<DataOf<Kind> | undefined> {
    const reply = await callReportingFailures<Kind>(request)
    if (reply?.status === GatewayStatus.Rejected) notifier.say(NotificationTone.Warning, EntryErrorKey[reply.error])
    return reply?.status === GatewayStatus.Data ? reply.data : undefined
  }

  return { call, callReportingFailures, callForData, onForbidden: (listener) => void forbiddenListeners.push(listener) }
}

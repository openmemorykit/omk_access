import { Outcome, type AccessResponse, type EntryError, type RejectedField, type RequestKind, type RequestOf, type ResponseData } from '../../src/shared'
import { AnswerOutcome, type AccessServer, type TimeoutAnswer } from '../../src/client/application/ports'
import { REQUEST_ID, done } from './shared-fixtures'

export type Answer = AccessResponse | TimeoutAnswer
export type Responder = Answer | ((request: Omit<RequestOf<RequestKind>, 'requestId'>) => Answer)

export interface FakeServer extends AccessServer {
  readonly requests: Omit<RequestOf<RequestKind>, 'requestId'>[]
  requestsOf(kind: RequestKind): Omit<RequestOf<RequestKind>, 'requestId'>[]
  answer(kind: RequestKind, responder: Responder): void
  answerDone(kind: RequestKind, data: ResponseData): void
}

export const FORBIDDEN: Answer = { requestId: REQUEST_ID, outcome: Outcome.Forbidden }
export const THROTTLED: Answer = { requestId: REQUEST_ID, outcome: Outcome.Throttled }
export const TIMEOUT: Answer = { outcome: AnswerOutcome.Timeout }

export function rejected(error: EntryError, field?: RejectedField): Answer {
  return field === undefined ? { requestId: REQUEST_ID, outcome: Outcome.Rejected, error } : { requestId: REQUEST_ID, outcome: Outcome.Rejected, error, field }
}

export function createFakeServer(): FakeServer {
  const requests: Omit<RequestOf<RequestKind>, 'requestId'>[] = []
  const responders = new Map<RequestKind, Responder>()
  return {
    requests,
    requestsOf: (kind) => requests.filter((request) => request.kind === kind),
    answer: (kind, responder) => void responders.set(kind, responder),
    answerDone: (kind, data) => void responders.set(kind, done(data)),
    request(request) {
      requests.push(request)
      const responder = responders.get(request.kind)
      if (responder === undefined) throw new Error(`the fake server has no answer for ${request.kind}`)
      return Promise.resolve(typeof responder === 'function' ? responder(request) : responder)
    },
  }
}

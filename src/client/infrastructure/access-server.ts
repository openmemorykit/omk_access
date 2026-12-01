import type { ClientEvents } from '@openmemorykit/core/shared'
import { errorText } from '../application/error-text'
import { AnswerOutcome, type AccessServer } from '../application/ports'
import { ACCESS_EVENT_SCHEMAS, AccessEvent, REQUEST_ID_MAX, REQUEST_TIMEOUT_MS, type AccessRequest, type AccessResponse } from '../../shared'

export interface RequestTimer {
  after(milliseconds: number, task: () => void): () => void
}

export interface AccessServerParts {
  readonly events: Pick<ClientEvents<typeof ACCESS_EVENT_SCHEMAS>, 'emitToServer' | 'onFromServer'>
  readonly timer: RequestTimer
  readonly firstNumber?: number
}

type Settle = (answer: AccessResponse | { readonly outcome: typeof AnswerOutcome.Timeout }) => void

const FIRST_REQUEST_NUMBER = 1

export function createAccessServer({ events, timer, firstNumber = FIRST_REQUEST_NUMBER }: AccessServerParts): AccessServer {
  const waiting = new Map<number, Settle>()
  let nextNumber = firstNumber

  function takeNumber(): number {
    const taken = nextNumber
    nextNumber = taken >= REQUEST_ID_MAX ? FIRST_REQUEST_NUMBER : taken + 1
    return taken
  }

  events.onFromServer(AccessEvent.Response, (response) => {
    const settle = waiting.get(response.requestId)
    if (settle === undefined) return
    waiting.delete(response.requestId)
    settle(response)
  })

  return {
    request: (request) =>
      new Promise((resolve, reject) => {
        const requestId = takeNumber()
        const cancelTimeout = timer.after(REQUEST_TIMEOUT_MS, () => {
          waiting.delete(requestId)
          resolve({ outcome: AnswerOutcome.Timeout })
        })
        waiting.set(requestId, (answer) => {
          cancelTimeout()
          resolve(answer)
        })
        try {
          events.emitToServer(AccessEvent.Request, { ...request, requestId } as AccessRequest)
        } catch (error) {
          waiting.delete(requestId)
          cancelTimeout()
          reject(error instanceof Error ? error : new Error(errorText(error)))
        }
      }),
  }
}

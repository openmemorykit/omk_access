import { createClientEvents, type ClientEventTransport } from '@openmemorykit/core/shared'
import { createEventBus } from '@openmemorykit/core/testing'
import { describe, expect, it } from 'vitest'
import { createAccessServer, type RequestTimer } from '../../../src/client/infrastructure/access-server'
import { AnswerOutcome } from '../../../src/client/application/ports'
import { ACCESS_EVENT_SCHEMAS, AccessEvent, Outcome, REQUEST_ID_MAX, REQUEST_TIMEOUT_MS, RequestKind } from '../../../src/shared'

interface SentRequest {
  readonly requestId: number
  readonly kind: string
}

class ManualTimer implements RequestTimer {
  readonly waits: { readonly milliseconds: number, readonly task: () => void, cancelled: boolean }[] = []
  after(milliseconds: number, task: () => void): () => void {
    const wait = { milliseconds, task, cancelled: false }
    this.waits.push(wait)
    return () => void (wait.cancelled = true)
  }
  expire(index: number): void {
    const wait = this.waits[index]
    if (wait !== undefined && !wait.cancelled) wait.task()
  }
}

function fixture(): { server: ReturnType<typeof createAccessServer>, timer: ManualTimer, sent: SentRequest[], answer: (payload: unknown) => void, flush: () => void } {
  const bus = createEventBus({ cross: (value) => structuredClone(value), crossFromLua: () => undefined, functionReferences: () => [] })
  const transport: ClientEventTransport = bus.client(5)
  const sent: SentRequest[] = []
  bus.server().onFromClient(AccessEvent.Request, (payload) => void sent.push(payload as SentRequest))
  const timer = new ManualTimer()
  const server = createAccessServer({ events: createClientEvents(ACCESS_EVENT_SCHEMAS, transport, () => undefined), timer })
  const answer = (payload: unknown): void => {
    bus.server().emitToClient(5, AccessEvent.Response, payload)
    bus.deliverNetwork()
  }
  return { server, timer, sent, answer, flush: () => bus.deliverNetwork() }
}

describe('the access server over the network events', () => {
  it('numbers each request from 1, sends it to the server and waits for the answer with the same number', async () => {
    const { server, sent, answer, flush } = fixture()
    const first = server.request<typeof RequestKind.QueuePage>({ kind: RequestKind.QueuePage, page: 1 })
    const second = server.request({ kind: RequestKind.RecentRefusals })
    flush()
    expect(sent).toEqual([{ requestId: 1, kind: RequestKind.QueuePage, page: 1 }, { requestId: 2, kind: RequestKind.RecentRefusals }])
    answer({ requestId: 2, outcome: Outcome.Throttled })
    answer({ requestId: 1, outcome: Outcome.Forbidden })
    expect(await second).toEqual({ requestId: 2, outcome: Outcome.Throttled })
    expect(await first).toEqual({ requestId: 1, outcome: Outcome.Forbidden })
  })

  it('gives up with a timeout after REQUEST_TIMEOUT_MS and cancels the wait when the answer comes first', async () => {
    const { server, timer, answer } = fixture()
    const answered = server.request({ kind: RequestKind.RecentRefusals })
    const expired = server.request({ kind: RequestKind.RecentRefusals })
    expect(timer.waits.map((wait) => wait.milliseconds)).toEqual([REQUEST_TIMEOUT_MS, REQUEST_TIMEOUT_MS])
    answer({ requestId: 1, outcome: Outcome.Throttled })
    await answered
    expect(timer.waits[0]?.cancelled).toBe(true)
    timer.expire(1)
    expect(await expired).toEqual({ outcome: AnswerOutcome.Timeout })
  })

  it('ignores an answer that comes after its request expired', async () => {
    const { server, timer, answer } = fixture()
    const expired = server.request({ kind: RequestKind.RecentRefusals })
    timer.expire(0)
    expect(await expired).toEqual({ outcome: AnswerOutcome.Timeout })
    const next = server.request({ kind: RequestKind.RecentRefusals })
    answer({ requestId: 1, outcome: Outcome.Forbidden })
    answer({ requestId: 2, outcome: Outcome.Throttled })
    expect(await next).toEqual({ requestId: 2, outcome: Outcome.Throttled })
  })

  it('ignores an answer with an unknown request number, and answers that do not match the schema', async () => {
    const { server, answer } = fixture()
    const waiting = server.request({ kind: RequestKind.RecentRefusals })
    answer({ requestId: 99, outcome: Outcome.Forbidden })
    answer({ requestId: 1, outcome: 'maybe' })
    answer('not an object')
    answer({ requestId: 1, outcome: Outcome.Throttled })
    expect(await waiting).toEqual({ requestId: 1, outcome: Outcome.Throttled })
  })

  it('settles a request only once, even when the server answers twice', async () => {
    const { server, answer } = fixture()
    const waiting = server.request({ kind: RequestKind.RecentRefusals })
    answer({ requestId: 1, outcome: Outcome.Throttled })
    answer({ requestId: 1, outcome: Outcome.Forbidden })
    expect(await waiting).toEqual({ requestId: 1, outcome: Outcome.Throttled })
  })

  it('rejects with the sending error, and drops its wait and its timer, when the request cannot be sent', async () => {
    const unsent = new Error('transport closed')
    const { server, timer } = unsendable(unsent)
    await expect(server.request({ kind: RequestKind.RecentRefusals })).rejects.toBe(unsent)
    expect(timer.waits.map((wait) => wait.cancelled)).toEqual([true])
  })

  it('rejects with an Error carrying the text of a sending failure that is not an Error', async () => {
    const { server } = unsendable('transport closed')
    await expect(server.request({ kind: RequestKind.RecentRefusals })).rejects.toThrow(new Error('transport closed'))
  })

  it('starts again at 1 after REQUEST_ID_MAX', () => {
    const counted = createAccessServerAt(REQUEST_ID_MAX - 1)
    for (let count = 0; count < 3; count += 1) void counted.server.request({ kind: RequestKind.RecentRefusals })
    expect(counted.sent.map((request) => request.requestId)).toEqual([REQUEST_ID_MAX - 1, REQUEST_ID_MAX, 1])
  })
})

function createAccessServerAt(firstNumber: number): { server: ReturnType<typeof createAccessServer>, sent: SentRequest[] } {
  const sent: SentRequest[] = []
  const events = createClientEvents(ACCESS_EVENT_SCHEMAS, {
    emitLocal: () => undefined,
    emitToServer: (_name, payload) => void sent.push(payload as SentRequest),
    onLocal: () => () => undefined,
    onFromServer: () => () => undefined,
  }, () => undefined)
  return { server: createAccessServer({ events, timer: new ManualTimer(), firstNumber }), sent }
}

function unsendable(thrown: unknown): { server: ReturnType<typeof createAccessServer>, timer: ManualTimer } {
  const timer = new ManualTimer()
  const events = createClientEvents(ACCESS_EVENT_SCHEMAS, {
    emitLocal: () => undefined,
    emitToServer: () => { throw thrown },
    onLocal: () => () => undefined,
    onFromServer: () => () => undefined,
  }, () => undefined)
  return { server: createAccessServer({ events, timer }), timer }
}

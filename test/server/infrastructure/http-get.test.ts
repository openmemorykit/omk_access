import { beforeEach, describe, expect, it } from 'vitest'
import type { HttpGet, HttpReply } from '../../../src/server/application/ports'
import {
  BODY_MAX_BYTES,
  createHttpGet,
  createHttpsGet,
  type ReplyStream,
  type RequestStream,
  type SendGet,
} from '../../../src/server/infrastructure/http-get'
import { createFakeTimer, type FakeTimer } from '../../support/fake-timer'

const URL_TEXT = 'https://example.invalid/api/thing'
const HEADERS = { Authorization: 'Bot fake-token-for-tests', 'User-Agent': 'tests' }
const TIMEOUT_MS = 2000
const PENDING = Symbol('pending')

type Listener = (chunk: string) => void

class FakeStream {
  private readonly listeners = new Map<string, Listener[]>()
  destroyed = false

  on(event: string, listener: Listener): this {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener])
    return this
  }

  emit(event: string, chunk = ''): void {
    for (const listener of this.listeners.get(event) ?? []) listener(chunk)
  }

  destroy(): this {
    this.destroyed = true
    return this
  }
}

class FakeReply extends FakeStream implements ReplyStream {
  encoding: string | null = null

  constructor(readonly statusCode: number | undefined, readonly headers: Readonly<Record<string, string | string[] | undefined>>) {
    super()
  }

  setEncoding(encoding: string): this {
    this.encoding = encoding
    return this
  }
}

class FakeRequest extends FakeStream implements RequestStream {}

interface SentGet {
  readonly url: string
  readonly headers: Readonly<Record<string, string>> | undefined
  readonly answer: (reply: ReplyStream) => void
  readonly request: FakeRequest
}

let timer: FakeTimer
let sent: SentGet[]
let turns: (() => void)[]
let http: HttpGet

const sendGet: SendGet = (url, options, answer) => {
  const request = new FakeRequest()
  sent.push({ url, headers: options.headers, answer, request })
  return request
}

function runTurns(): void {
  const waiting = turns
  turns = []
  waiting.forEach((task) => { task() })
}

async function outcomeOf(promise: Promise<HttpReply | null>): Promise<HttpReply | null | typeof PENDING> {
  let outcome: HttpReply | null | typeof PENDING = PENDING
  void promise.then((value) => { outcome = value })
  await Promise.resolve()
  await Promise.resolve()
  return outcome
}

function lastSent(): SentGet {
  const last = sent.at(-1)
  if (last === undefined) throw new Error('no request sent')
  return last
}

function answer(status: number | undefined, headers: Readonly<Record<string, string | string[] | undefined>>, chunks: readonly string[]): FakeReply {
  const reply = new FakeReply(status, headers)
  lastSent().answer(reply)
  chunks.forEach((chunk) => { reply.emit('data', chunk) })
  reply.emit('end')
  return reply
}

beforeEach(() => {
  timer = createFakeTimer()
  sent = []
  turns = []
  http = createHttpGet({ send: sendGet, timer, nextTurn: (task) => { turns.push(task) } })
})

describe('http get', () => {
  it('sends the URL and the headers, and gives the status, the body and the headers in lower case', async () => {
    const promise = http.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    expect(lastSent().url).toBe(URL_TEXT)
    expect(lastSent().headers).toEqual(HEADERS)
    const reply = answer(200, { 'Content-Type': 'application/json', 'x-ratelimit-remaining': '4', 'set-cookie': ['a=1', 'b=2'], 'x-absent': undefined }, ['{"roles":', '[]}'])
    runTurns()
    expect(reply.encoding).toBe('utf8')
    expect(await promise).toEqual({
      status: 200,
      body: '{"roles":[]}',
      headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '4', 'set-cookie': 'a=1, b=2' },
    })
  })

  it('resolves through the scheduling port, not inside the end callback', async () => {
    const promise = http.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    answer(204, {}, [])
    expect(await outcomeOf(promise)).toBe(PENDING)
    expect(turns).toHaveLength(1)
    runTurns()
    expect(await outcomeOf(promise)).toEqual({ status: 204, body: '', headers: {} })
  })

  it('arms the timeout and cancels it once the reply has ended', async () => {
    const promise = http.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    expect(timer.delays).toEqual([TIMEOUT_MS])
    answer(200, {}, ['ok'])
    expect(timer.pending()).toBe(0)
    runTurns()
    await promise
  })

  it('gives null at the timeout, destroys the request, and ignores a late reply', async () => {
    const promise = http.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    timer.advance(TIMEOUT_MS - 1)
    expect(lastSent().request.destroyed).toBe(false)
    timer.advance(1)
    expect(lastSent().request.destroyed).toBe(true)
    runTurns()
    expect(await promise).toBeNull()
    expect(answer(200, {}, ['late']).destroyed).toBe(true)
    lastSent().request.emit('error')
    expect(turns).toHaveLength(0)
  })

  it('arms no timeout for a module that answers before it returns (t10 M5)', async () => {
    const synchronous: SendGet = (url, options, reply) => {
      const request = sendGet(url, options, reply)
      const fake = new FakeReply(200, {})
      reply(fake)
      fake.emit('end')
      return request
    }
    const promise = createHttpGet({ send: synchronous, timer, nextTurn: (task) => { turns.push(task) } }).get(URL_TEXT, HEADERS, TIMEOUT_MS)
    runTurns()
    expect(await promise).toEqual({ status: 200, body: '', headers: {} })
    expect(timer.pending()).toBe(0)
  })

  it('gives null on a network error of the request, once', async () => {
    const promise = http.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    lastSent().request.emit('error')
    lastSent().request.emit('error')
    expect(turns).toHaveLength(1)
    expect(timer.pending()).toBe(0)
    runTurns()
    expect(await promise).toBeNull()
  })

  it('gives null on an error of the reply in the middle of the body', async () => {
    const promise = http.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    const reply = new FakeReply(200, {})
    lastSent().answer(reply)
    reply.emit('data', 'half')
    reply.emit('error')
    reply.emit('end')
    expect(turns).toHaveLength(1)
    runTurns()
    expect(await promise).toBeNull()
  })

  it('reads a body of exactly the limit', async () => {
    const promise = http.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    answer(200, {}, ['x'.repeat(BODY_MAX_BYTES - 1), 'x'])
    runTurns()
    expect((await promise)?.body).toHaveLength(BODY_MAX_BYTES)
  })

  it('gives null past the body limit, destroys the request, and reads no further', async () => {
    const promise = http.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    const reply = answer(200, {}, ['x'.repeat(BODY_MAX_BYTES), 'x', 'more'])
    expect(lastSent().request.destroyed).toBe(true)
    expect(reply.destroyed).toBe(true)
    expect(turns).toHaveLength(1)
    runTurns()
    expect(await promise).toBeNull()
  })

  it('counts the limit in bytes, not in characters (t10 M1)', async () => {
    const promise = http.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    const threeBytes = '€'
    answer(200, {}, [threeBytes.repeat(BODY_MAX_BYTES / 3 + 1)])
    runTurns()
    expect(await promise).toBeNull()
  })

  it('keeps BODY_MAX_BYTES at 64 KB', () => {
    expect(BODY_MAX_BYTES).toBe(64 * 1024)
  })

  it('reads a missing status code as 0', async () => {
    const promise = http.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    answer(undefined, {}, [])
    runTurns()
    expect((await promise)?.status).toBe(0)
  })

  it('gives null when the module throws at once, and leaves no timeout armed', async () => {
    const throwing = createHttpGet({ send: () => { throw new Error('Invalid character in header content ["Authorization"]') }, timer, nextTurn: (task) => { turns.push(task) } })
    const promise = throwing.get(URL_TEXT, HEADERS, TIMEOUT_MS)
    expect(timer.pending()).toBe(0)
    runTurns()
    expect(await promise).toBeNull()
  })
})

describe('https get', () => {
  it('builds an HttpGet over the https module without sending anything', () => {
    expect(typeof createHttpsGet(timer).get).toBe('function')
    expect(timer.pending()).toBe(0)
  })
})

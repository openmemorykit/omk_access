import type { ValueOf } from '@openmemorykit/core/shared'
import { get as sendHttpsGet } from 'https'
import type { HttpGet, HttpReply, Timer } from '../application/ports'
import { utf8Length } from './utf8-length'

export const BODY_MAX_BYTES = 65_536
const BODY_ENCODING = 'utf8'
const HEADER_VALUES_SEPARATOR = ', '
const MISSING_STATUS = 0

const StreamEvent = { Data: 'data', End: 'end', Error: 'error' } as const
type StreamEvent = ValueOf<typeof StreamEvent>

type ReplyHeaders = Readonly<Record<string, string | readonly string[] | undefined>>

export interface ReplyStream {
  readonly statusCode?: number | undefined
  readonly headers: ReplyHeaders
  setEncoding(encoding: typeof BODY_ENCODING): unknown
  on(event: StreamEvent, listener: (chunk: string) => void): unknown
  destroy(): unknown
}

export interface RequestStream {
  on(event: typeof StreamEvent.Error, listener: () => void): unknown
  destroy(): unknown
}

export interface GetOptions {
  readonly headers: Readonly<Record<string, string>>
}

export type SendGet = (url: string, options: GetOptions, answer: (reply: ReplyStream) => void) => RequestStream

export interface HttpGetParts {
  readonly send: SendGet
  readonly timer: Timer
  readonly nextTurn: (task: () => void) => void
}

interface Exchange {
  readonly settled: () => boolean
  readonly settle: (reply: HttpReply | null) => void
  readonly abort: () => void
}

function lowerCaseHeaders(headers: ReplyHeaders): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(headers).flatMap(([name, value]) => {
    if (value === undefined) return []
    return [[name.toLowerCase(), typeof value === 'string' ? value : value.join(HEADER_VALUES_SEPARATOR)]]
  }))
}

function readReply(reply: ReplyStream, exchange: Exchange): void {
  if (exchange.settled()) {
    reply.destroy()
    return
  }
  const chunks: string[] = []
  let readBytes = 0
  reply.setEncoding(BODY_ENCODING)
  reply.on(StreamEvent.Data, (chunk) => {
    readBytes += utf8Length(chunk)
    if (readBytes <= BODY_MAX_BYTES) chunks.push(chunk)
    else if (!exchange.settled()) {
      exchange.settle(null)
      reply.destroy()
      exchange.abort()
    }
  })
  reply.on(StreamEvent.End, () => { exchange.settle({ status: reply.statusCode ?? MISSING_STATUS, body: chunks.join(''), headers: lowerCaseHeaders(reply.headers) }) })
  reply.on(StreamEvent.Error, () => { exchange.settle(null) })
}

function exchange(parts: HttpGetParts, url: string, headers: Readonly<Record<string, string>>, timeoutMs: number): Promise<HttpReply | null> {
  return new Promise((resolve) => {
    let settled = false
    let cancelTimeout = (): void => undefined
    let request: RequestStream | null = null
    const current: Exchange = {
      settled: () => settled,
      settle(reply) {
        if (settled) return
        settled = true
        cancelTimeout()
        parts.nextTurn(() => { resolve(reply) })
      },
      abort: () => { request?.destroy() },
    }
    cancelTimeout = parts.timer.after(timeoutMs, () => {
      current.settle(null)
      current.abort()
    })
    try {
      request = parts.send(url, { headers }, (reply) => { readReply(reply, current) })
    } catch {
      current.settle(null)
      return
    }
    request.on(StreamEvent.Error, () => { current.settle(null) })
  })
}

export function createHttpGet(parts: HttpGetParts): HttpGet {
  return { get: (url, headers, timeoutMs) => exchange(parts, url, headers, timeoutMs) }
}

export function createHttpsGet(timer: Timer): HttpGet {
  return createHttpGet({ send: sendHttpsGet, timer, nextTurn: (task) => { setImmediate(task) } })
}

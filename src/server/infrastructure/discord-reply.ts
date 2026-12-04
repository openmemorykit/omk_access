import type { ValueOf } from '@openmemorykit/core/shared'
import * as v from 'valibot'
import type { HttpReply } from '../application/ports'
import { isDiscordId } from '../domain/role-levels'

export const PAUSE_MAX_MS = 60_000
const MS_PER_SECOND = 1000
const NO_PAUSE = 0
const NO_REQUEST_LEFT = 0
const RETRY_PAUSE_MIN_MS = 1000

const HttpStatus = { Ok: 200, Unauthorized: 401, Forbidden: 403, NotFound: 404, TooManyRequests: 429 } as const
const DiscordErrorCode = { UnknownMember: 10007, UnknownUser: 10013 } as const
const NOT_MEMBER_CODES: ReadonlySet<number> = new Set([DiscordErrorCode.UnknownMember, DiscordErrorCode.UnknownUser])

const Header = { RetryAfter: 'retry-after', Remaining: 'x-ratelimit-remaining', ResetAfter: 'x-ratelimit-reset-after' } as const
type Header = ValueOf<typeof Header>

export const ReplyLine = { None: 'none', Unauthorized: 'unauthorized', Failed: 'failed' } as const
export type ReplyLine = ValueOf<typeof ReplyLine>

export interface ReplyOutcome {
  readonly roles: readonly string[] | null
  readonly line: ReplyLine
  readonly pauseMs: number
}

const MemberSchema = v.object({ roles: v.array(v.pipe(v.string(), v.check(isDiscordId))) })
const ErrorSchema = v.object({ code: v.number() })
const RetrySchema = v.object({ retry_after: v.pipe(v.number(), v.finite(), v.minValue(0)) })
const SecondsTextSchema = v.pipe(v.string(), v.regex(/^\d{1,9}(?:\.\d{1,6})?$/), v.transform(Number))

const UNKNOWN: ReplyOutcome = { roles: null, line: ReplyLine.Failed, pauseMs: NO_PAUSE }
const REFUSED: ReplyOutcome = { roles: null, line: ReplyLine.Unauthorized, pauseMs: PAUSE_MAX_MS }

function parsedJson(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    return undefined
  }
}

function headerSeconds(headers: HttpReply['headers'], name: Header): number | null {
  const parsed = v.safeParse(SecondsTextSchema, headers[name])
  return parsed.success ? parsed.output : null
}

function pauseOf(seconds: number | null): number {
  if (seconds === null) return PAUSE_MAX_MS
  return Math.min(Math.ceil(seconds * MS_PER_SECOND), PAUSE_MAX_MS)
}

function retryPause(json: unknown, headers: HttpReply['headers']): number {
  const body = v.safeParse(RetrySchema, json)
  const pauseMs = pauseOf(body.success ? body.output.retry_after : headerSeconds(headers, Header.RetryAfter))
  return Math.max(pauseMs, RETRY_PAUSE_MIN_MS)
}

function bucketPause(headers: HttpReply['headers']): number {
  if (headerSeconds(headers, Header.Remaining) !== NO_REQUEST_LEFT) return NO_PAUSE
  return pauseOf(headerSeconds(headers, Header.ResetAfter))
}

function memberOutcome(json: unknown): ReplyOutcome {
  const member = v.safeParse(MemberSchema, json)
  return member.success ? { roles: member.output.roles, line: ReplyLine.None, pauseMs: NO_PAUSE } : UNKNOWN
}

function notFoundOutcome(json: unknown): ReplyOutcome {
  const error = v.safeParse(ErrorSchema, json)
  return error.success && NOT_MEMBER_CODES.has(error.output.code) ? { roles: [], line: ReplyLine.None, pauseMs: NO_PAUSE } : REFUSED
}

function statusOutcome(reply: HttpReply, json: unknown): ReplyOutcome {
  switch (reply.status) {
    case HttpStatus.Ok:
      return memberOutcome(json)
    case HttpStatus.NotFound:
      return notFoundOutcome(json)
    case HttpStatus.Unauthorized:
    case HttpStatus.Forbidden:
      return REFUSED
    case HttpStatus.TooManyRequests:
      return { roles: null, line: ReplyLine.None, pauseMs: retryPause(json, reply.headers) }
    default:
      return UNKNOWN
  }
}

export function interpretReply(reply: HttpReply): ReplyOutcome {
  const outcome = statusOutcome(reply, parsedJson(reply.body))
  return { ...outcome, pauseMs: Math.max(outcome.pauseMs, bucketPause(reply.headers)) }
}

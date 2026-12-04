import {
  createOperationLimiter,
  createRejectionLog,
  createServerEvents,
  fullBucket,
  printable,
  takeTokens,
  type BucketSettings,
  type ServerEventTransport,
  type TokenBucket,
} from '@openmemorykit/core/shared'
import {
  ACCESS_EVENT_SCHEMAS,
  AccessEvent,
  EntryError,
  Outcome,
  REQUEST_WINDOW_MS,
  RequestKind,
  REQUESTS_PER_WINDOW,
  type AccessRequest,
  type AccessResponse,
  type RequestOf,
  type ResponseData,
  type Result,
} from '../../shared'
import type { AccessService } from '../application/access-service'
import { ActorKind, type AccessControl, type Actor, type Clock, type PlayerIdentity, type Translate } from '../application/ports'
import type { QueueService } from '../application/queue/ports'

export interface ChannelDependencies {
  readonly access: AccessService
  readonly queue: QueueService
  readonly control: AccessControl
  readonly identity: PlayerIdentity
  readonly transport: ServerEventTransport
  readonly clock: Clock
  readonly translate: Translate
  readonly print: (line: string) => void
}

export const ChannelEvent = { PlayerDropped: 'playerDropped' } as const

type Answer = { readonly ok: true, readonly data: ResponseData } | { readonly ok: false, readonly error: EntryError }
type RoutedKind = Exclude<RequestKind, typeof RequestKind.AdminStatus>
type Routes = { readonly [Kind in RoutedKind]: (request: RequestOf<Kind>, actor: Actor) => Answer }

const MILLISECONDS_PER_SECOND = 1000
const REQUEST_BUCKET: BucketSettings = { capacity: REQUESTS_PER_WINDOW, refillPerSecond: REQUESTS_PER_WINDOW / (REQUEST_WINDOW_MS / MILLISECONDS_PER_SECOND) }
const REQUEST_COST = 1

function done(data: ResponseData): Answer {
  return { ok: true, data }
}

function answerOf<Value>(result: Result<Value, EntryError>, dataOf: (value: Value) => ResponseData): Answer {
  return result.ok ? done(dataOf(result.value)) : { ok: false, error: result.error }
}

function createRoutes({ access, queue }: ChannelDependencies): Routes {
  return {
    [RequestKind.ListPage]: (request) => answerOf(access.listPage(request.page), (page) => ({ kind: RequestKind.ListPage, page, levels: access.levels() })),
    [RequestKind.AddEntry]: (request, actor) => answerOf(access.addEntry(actor, request.identifier, printable(request.label)), (entry) => ({ kind: RequestKind.AddEntry, entry, levels: access.levels() })),
    [RequestKind.RemoveEntry]: (request, actor) => answerOf(access.removeEntry(actor, request.identifier), ({ record }) => ({ kind: RequestKind.RemoveEntry, entry: record, levels: access.levels() })),
    [RequestKind.SetWhitelistEnabled]: (request, actor) => answerOf(access.setWhitelistEnabled(actor, request.enabled), () => ({ kind: RequestKind.SetWhitelistEnabled, enabled: request.enabled })),
    [RequestKind.RecentRefusals]: () => done({ kind: RequestKind.RecentRefusals, refusals: access.recentRefusals() }),
    [RequestKind.PriorityPage]: (request) => done({ kind: RequestKind.PriorityPage, page: access.priorityPage(request.page), levels: access.levels() }),
    [RequestKind.SetPriority]: (request, actor) => answerOf(
      access.setPriority(actor, request.identifier, request.priority, request.label === undefined ? undefined : printable(request.label)),
      (entry) => ({ kind: RequestKind.SetPriority, entry, levels: access.levels() }),
    ),
    [RequestKind.QueuePage]: (request) => done({ kind: RequestKind.QueuePage, view: queue.view(request.page) }),
    [RequestKind.SetQueueEnabled]: (request, actor) => answerOf(access.setQueueEnabled(actor, request.enabled), () => ({ kind: RequestKind.SetQueueEnabled, enabled: request.enabled })),
    [RequestKind.RemoveRecord]: (request, actor) => answerOf(access.removeRecord(actor, request.identifier), () => ({ kind: RequestKind.RemoveRecord, identifier: request.identifier })),
  }
}

function createRequestLimiter(clock: Clock): { allows(source: number): boolean, forget(source: number): void } {
  const buckets = new Map<number, TokenBucket>()
  return {
    allows(source) {
      const now = clock.now()
      const taken = takeTokens(buckets.get(source) ?? fullBucket(REQUEST_BUCKET, now), REQUEST_BUCKET, REQUEST_COST, now)
      buckets.set(source, taken.bucket)
      return taken.allowed
    },
    forget: (source) => {
      buckets.delete(source)
    },
  }
}

function printSafely(print: (line: string) => void, lineOf: () => string): void {
  try {
    print(printable(lineOf()))
  } catch {
    return
  }
}

function responseOf(requestId: number, answer: Answer): AccessResponse {
  return answer.ok ? { requestId, outcome: Outcome.Done, data: answer.data } : { requestId, outcome: Outcome.Rejected, error: answer.error }
}

function answerAdministrator(dependencies: ChannelDependencies, routes: Routes, request: AccessRequest, source: number): AccessResponse {
  const { access, control, identity } = dependencies
  const admin = control.canAdminister(source)
  if (request.kind === RequestKind.AdminStatus) {
    return responseOf(request.requestId, done({ kind: RequestKind.AdminStatus, admin, levels: admin ? access.levels() : [] }))
  }
  if (!admin) return { requestId: request.requestId, outcome: Outcome.Forbidden }
  const actor: Actor = { kind: ActorKind.Player, source, name: identity.nameOf(source) }
  const route = routes[request.kind] as (routed: AccessRequest, actor: Actor) => Answer
  return responseOf(request.requestId, route(request, actor))
}

export function createRequestChannel(dependencies: ChannelDependencies): void {
  const { transport, clock, translate, print } = dependencies
  const routes = createRoutes(dependencies)
  const limiter = createRequestLimiter(clock)
  const allowsThrottleLine = createOperationLimiter(clock)
  const events = createServerEvents(ACCESS_EVENT_SCHEMAS, transport, createRejectionLog(print, clock))
  const reportFailure = (request: AccessRequest, source: number, error: unknown): void => {
    printSafely(print, () => translate('channel.failed', { kind: request.kind, source, error: String(error) }))
  }
  const answer = (request: AccessRequest, source: number): AccessResponse => {
    if (!limiter.allows(source)) {
      if (allowsThrottleLine(String(source))) printSafely(print, () => translate('channel.throttled', { source }))
      return { requestId: request.requestId, outcome: Outcome.Throttled }
    }
    try {
      return answerAdministrator(dependencies, routes, request, source)
    } catch (error) {
      reportFailure(request, source, error)
      return { requestId: request.requestId, outcome: Outcome.Rejected, error: EntryError.Unavailable }
    }
  }
  events.onFromClient(AccessEvent.Request, (request, source) => {
    try {
      events.emitToClient(source, AccessEvent.Response, answer(request, source))
    } catch (error) {
      reportFailure(request, source, error)
    }
  })
  on(ChannelEvent.PlayerDropped, () => limiter.forget(Number(source)))
}

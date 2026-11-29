import { createServerEvents, type ServerEvents } from '@openmemorykit/core/shared'
import type { EventBus } from '@openmemorykit/core/testing'
import { ActorKind, type Actor } from '../../src/server/application/ports'
import type { AccessService } from '../../src/server/application/access-service'
import { ACCESS_EVENT_SCHEMAS, AccessEvent, Outcome, RequestKind, type AccessRequest, type AccessResponse, type EntryError, type Result } from '../../src/shared'

type Reply = AccessResponse extends infer Each ? (Each extends AccessResponse ? Omit<Each, 'requestId'> : never) : never

function answer<Value>(result: Result<Value, EntryError>, data: (value: Value) => Extract<AccessResponse, { outcome: 'done' }>['data']): Reply {
  return result.ok ? { outcome: Outcome.Done, data: data(result.value) } : { outcome: Outcome.Rejected, error: result.error }
}

function replyTo(service: AccessService, actor: Actor, request: AccessRequest, admin: boolean): Reply {
  const levels = service.levels()
  if (request.kind === RequestKind.AdminStatus) return { outcome: Outcome.Done, data: { kind: request.kind, admin, levels: admin ? levels : [] } }
  if (!admin) return { outcome: Outcome.Forbidden }
  switch (request.kind) {
    case RequestKind.ListPage:
      return { outcome: Outcome.Done, data: { kind: request.kind, page: service.listPage(request.page), levels } }
    case RequestKind.PriorityPage:
      return { outcome: Outcome.Done, data: { kind: request.kind, page: service.priorityPage(request.page), levels } }
    case RequestKind.AddEntry:
      return answer(service.addEntry(actor, request.identifier, request.label), (entry) => ({ kind: request.kind, entry, levels }))
    case RequestKind.RemoveEntry:
      return answer(service.removeEntry(actor, request.identifier), (entry) => ({ kind: request.kind, entry, levels }))
    case RequestKind.SetPriority:
      return answer(service.setPriority(actor, request.identifier, request.priority, request.label), (entry) => ({ kind: request.kind, entry, levels }))
    case RequestKind.RemoveRecord:
      return answer(service.removeRecord(actor, request.identifier), () => ({ kind: request.kind, identifier: request.identifier }))
    case RequestKind.RecentRefusals:
      return { outcome: Outcome.Done, data: { kind: request.kind, refusals: service.recentRefusals() } }
    case RequestKind.SetWhitelistEnabled:
      return answer(service.setWhitelistEnabled(actor, request.enabled), () => ({ kind: request.kind, enabled: request.enabled }))
    default:
      throw new Error(`the test endpoint does not answer ${request.kind}`)
  }
}

export function serveAccess(bus: EventBus, service: AccessService, adminSource: number, admin = true): AccessRequest[] {
  const events: ServerEvents<typeof ACCESS_EVENT_SCHEMAS> = createServerEvents(ACCESS_EVENT_SCHEMAS, bus.server(), () => undefined)
  const requests: AccessRequest[] = []
  events.onFromClient(AccessEvent.Request, (request, source) => {
    requests.push(request)
    const actor: Actor = { kind: ActorKind.Player, source: adminSource, name: 'Admin' }
    events.emitToClient(source, AccessEvent.Response, { requestId: request.requestId, ...replyTo(service, actor, request, admin) })
  })
  return requests
}

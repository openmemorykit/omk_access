import { createEventBus, createManualClock, createSerializationFake, EmptyTableShape, type EventBus, type ManualClock } from '@openmemorykit/core/testing'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ActorKind, type PlayerIdentity } from '../../../src/server/application/ports'
import { AccessAce, createAccessControl } from '../../../src/server/infrastructure/access-control'
import { FivemEvent } from '../../../src/server/infrastructure/fivem-events'
import { createRequestChannel } from '../../../src/server/infrastructure/request-channel'
import { AccessEvent, EntryError, Outcome, RequestKind, REQUEST_WINDOW_MS, REQUESTS_PER_WINDOW, type AccessResponse, type PriorityLevel } from '../../../src/shared'
import { aRecordView, decodeText, echoTranslate, FakeAccess, FakeQueue, installFivemEvents, setEventSource, type FivemEvents } from '../../support/fake-fivem-connection'
import { LICENSE_IDENTIFIER } from '../../support/fake-ports'

const ADMIN_SOURCE = 3
const PLAYER_SOURCE = 4
const CONSOLE_SOURCE = 0
const REQUEST_ID = 41
const LEVELS: readonly PriorityLevel[] = [{ name: 'staff', weight: 100 }, { name: 'vip', weight: 50 }]
const ADMIN_ACTOR = { kind: ActorKind.Player, source: ADMIN_SOURCE, name: `Player ${ADMIN_SOURCE}` }

const identity: PlayerIdentity = {
  identifiersOf: () => [],
  nameOf: (source) => `Player ${source}`,
  connectedIdentifiers: () => new Set(),
}

let events: FivemEvents
let bus: EventBus
let clock: ManualClock
let access: FakeAccess
let queue: FakeQueue
let lines: string[]
let responses: Map<number, AccessResponse[]>

beforeEach(() => {
  events = installFivemEvents()
  events.aces.set(ADMIN_SOURCE, new Set([AccessAce.Admin, 'command']))
  events.aces.set(PLAYER_SOURCE, new Set(['command']))
  bus = createEventBus(createSerializationFake(EmptyTableShape.List))
  clock = createManualClock(1_764_000_000_000)
  access = new FakeAccess()
  access.currentLevels = LEVELS
  queue = new FakeQueue()
  lines = []
  responses = new Map()
  createRequestChannel({
    access, queue, identity, clock, translate: echoTranslate,
    control: createAccessControl(),
    transport: bus.server(),
    print: (line) => lines.push(line),
  })
})

afterEach(() => events.restore())

function send(source: number, payload: unknown): void {
  const client = bus.client(source)
  if (!responses.has(source)) {
    responses.set(source, [])
    client.onFromServer(AccessEvent.Response, (response) => responses.get(source)?.push(response as AccessResponse))
  }
  client.emitToServer(AccessEvent.Request, payload)
  bus.deliverNetwork()
  bus.deliverNetwork()
}

function ask(source: number, request: Record<string, unknown>): AccessResponse | undefined {
  send(source, { requestId: REQUEST_ID, ...request })
  return responses.get(source)?.at(-1)
}

describe('request channel: rights', () => {
  it.each([
    { kind: RequestKind.ListPage, page: 1 },
    { kind: RequestKind.AddEntry, identifier: LICENSE_IDENTIFIER, label: 'Alex' },
    { kind: RequestKind.RemoveEntry, identifier: LICENSE_IDENTIFIER },
    { kind: RequestKind.SetWhitelistEnabled, enabled: true },
    { kind: RequestKind.RecentRefusals },
    { kind: RequestKind.PriorityPage, page: 1 },
    { kind: RequestKind.SetPriority, identifier: LICENSE_IDENTIFIER, priority: 'vip' },
    { kind: RequestKind.QueuePage, page: 1 },
    { kind: RequestKind.SetQueueEnabled, enabled: true },
    { kind: RequestKind.RemoveRecord, identifier: LICENSE_IDENTIFIER },
  ])('forbids $kind to a player without omk_access.admin, even with command, and changes nothing', (request) => {
    expect(ask(PLAYER_SOURCE, request)).toEqual({ requestId: REQUEST_ID, outcome: Outcome.Forbidden })
    expect(access.calls).toEqual([])
    expect(queue.viewedPages).toEqual([])
  })

  it('checks the ACE at each request', () => {
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.RecentRefusals })?.outcome).toBe(Outcome.Done)
    events.aces.set(ADMIN_SOURCE, new Set(['command']))
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.RecentRefusals })?.outcome).toBe(Outcome.Forbidden)
  })

  it('answers adminStatus without the right: admin false and no level', () => {
    expect(ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })).toEqual({
      requestId: REQUEST_ID, outcome: Outcome.Done, data: { kind: RequestKind.AdminStatus, admin: false, levels: [] },
    })
  })

  it('answers adminStatus with the right: admin true and the levels', () => {
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.AdminStatus })).toEqual({
      requestId: REQUEST_ID, outcome: Outcome.Done, data: { kind: RequestKind.AdminStatus, admin: true, levels: LEVELS },
    })
  })
})

describe('request channel: routes', () => {
  it('routes the whitelist requests to the access service, with the player as actor', () => {
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.ListPage, page: 2 })).toEqual({
      requestId: REQUEST_ID, outcome: Outcome.Done,
      data: { kind: RequestKind.ListPage, page: { whitelistEnabled: true, page: 2, pageCount: 1, total: 0, entries: [] }, levels: LEVELS },
    })
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.AddEntry, identifier: LICENSE_IDENTIFIER, label: 'Alex' })).toMatchObject({
      outcome: Outcome.Done, data: { kind: RequestKind.AddEntry, entry: aRecordView(LICENSE_IDENTIFIER), levels: LEVELS },
    })
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.RemoveEntry, identifier: LICENSE_IDENTIFIER })).toMatchObject({
      outcome: Outcome.Done, data: { kind: RequestKind.RemoveEntry, entry: null, levels: LEVELS },
    })
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.SetWhitelistEnabled, enabled: true })).toMatchObject({
      outcome: Outcome.Done, data: { kind: RequestKind.SetWhitelistEnabled, enabled: true },
    })
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.RecentRefusals })).toMatchObject({ outcome: Outcome.Done, data: { kind: RequestKind.RecentRefusals, refusals: [] } })
    expect(access.calls).toEqual([
      { method: 'listPage', args: [2] },
      { method: 'addEntry', args: [ADMIN_ACTOR, LICENSE_IDENTIFIER, 'Alex'] },
      { method: 'removeEntry', args: [ADMIN_ACTOR, LICENSE_IDENTIFIER] },
      { method: 'setWhitelistEnabled', args: [ADMIN_ACTOR, true] },
      { method: 'recentRefusals', args: [] },
    ])
  })

  it('routes the priority and queue switch requests to the access service', () => {
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.PriorityPage, page: 3 })).toMatchObject({
      outcome: Outcome.Done, data: { kind: RequestKind.PriorityPage, page: { page: 3 }, levels: LEVELS },
    })
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.SetPriority, identifier: LICENSE_IDENTIFIER, priority: 'vip', label: 'Sam' })).toMatchObject({
      outcome: Outcome.Done, data: { kind: RequestKind.SetPriority, entry: { priority: 'vip' }, levels: LEVELS },
    })
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.SetPriority, identifier: LICENSE_IDENTIFIER, priority: null })?.outcome).toBe(Outcome.Done)
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.SetQueueEnabled, enabled: false })).toMatchObject({
      outcome: Outcome.Done, data: { kind: RequestKind.SetQueueEnabled, enabled: false },
    })
    expect(access.calls).toEqual([
      { method: 'priorityPage', args: [3] },
      { method: 'setPriority', args: [ADMIN_ACTOR, LICENSE_IDENTIFIER, 'vip', 'Sam'] },
      { method: 'setPriority', args: [ADMIN_ACTOR, LICENSE_IDENTIFIER, null, undefined] },
      { method: 'setQueueEnabled', args: [ADMIN_ACTOR, false] },
    ])
  })

  it('removes a whole record for an administrator and answers its identifier', () => {
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.RemoveRecord, identifier: LICENSE_IDENTIFIER })).toEqual({
      requestId: REQUEST_ID, outcome: Outcome.Done, data: { kind: RequestKind.RemoveRecord, identifier: LICENSE_IDENTIFIER },
    })
    expect(access.callsOf('removeRecord')).toEqual([[ADMIN_ACTOR, LICENSE_IDENTIFIER]])
  })

  it('answers queuePage with the view of the queue', () => {
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.QueuePage, page: 2 })).toMatchObject({
      outcome: Outcome.Done, data: { kind: RequestKind.QueuePage, view: { page: 2, capacity: 48 } },
    })
    expect(queue.viewedPages).toEqual([2])
  })

  it('rereads the levels at each page and record answer', () => {
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.ListPage, page: 1 })).toMatchObject({ data: { levels: LEVELS } })
    const changed = [{ name: 'gold', weight: 10 }]
    access.currentLevels = changed
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.PriorityPage, page: 1 })).toMatchObject({ data: { levels: changed } })
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.AddEntry, identifier: LICENSE_IDENTIFIER, label: '' })).toMatchObject({ data: { levels: changed } })
  })

  it('answers the error of the access service as a rejection', () => {
    access.failure = EntryError.Duplicate
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.AddEntry, identifier: LICENSE_IDENTIFIER, label: 'Alex' })).toEqual({
      requestId: REQUEST_ID, outcome: Outcome.Rejected, error: EntryError.Duplicate,
    })
  })

  it('neutralises the labels before the access service, without cutting them', () => {
    ask(ADMIN_SOURCE, { kind: RequestKind.AddEntry, identifier: LICENSE_IDENTIFIER, label: `^1${'a'.repeat(29)}\n` })
    ask(ADMIN_SOURCE, { kind: RequestKind.SetPriority, identifier: LICENSE_IDENTIFIER, priority: 'vip', label: '^2Sam‮' })
    expect(access.callsOf('addEntry')[0]?.[2]).toBe(`^ 1${'a'.repeat(29)} `)
    expect(access.callsOf('setPriority')[0]?.[3]).toBe('^ 2Sam ')
  })

  it('answers unavailable to listPage when the access service says the state is unavailable', () => {
    access.listPage = () => ({ ok: false, error: EntryError.Unavailable })
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.ListPage, page: 1 })).toEqual({ requestId: REQUEST_ID, outcome: Outcome.Rejected, error: EntryError.Unavailable })
    expect(lines).toEqual([])
  })

  it('answers unavailable and writes one line when the access service throws', () => {
    access.listPage = () => { throw new Error('^1state\nbroken') }
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.ListPage, page: 1 })).toEqual({ requestId: REQUEST_ID, outcome: Outcome.Rejected, error: EntryError.Unavailable })
    expect(lines.map((line) => decodeText(line))).toEqual([{ key: 'channel.failed', params: { kind: RequestKind.ListPage, source: ADMIN_SOURCE, error: 'Error: ^ 1state\nbroken' } }])
  })

  it('writes one line when the answer cannot be sent', () => {
    bus = createEventBus(createSerializationFake(EmptyTableShape.List))
    const server = bus.server()
    server.emitToClient = () => { throw new Error('player gone') }
    createRequestChannel({ access, queue, identity, clock, translate: echoTranslate, control: createAccessControl(), transport: server, print: (line) => lines.push(line) })
    send(ADMIN_SOURCE, { requestId: REQUEST_ID, kind: RequestKind.RecentRefusals })
    expect(lines.map((line) => decodeText(line).key)).toEqual(['channel.failed'])
  })
})

describe('request channel with a console that throws', () => {
  beforeEach(() => {
    bus = createEventBus(createSerializationFake(EmptyTableShape.List))
    createRequestChannel({
      access, queue, identity, clock, translate: echoTranslate,
      control: createAccessControl(),
      transport: bus.server(),
      print: () => { throw new Error('console closed') },
    })
  })

  it('still answers unavailable when the access service throws', () => {
    access.listPage = () => { throw new Error('state broken') }
    expect(() => ask(ADMIN_SOURCE, { kind: RequestKind.ListPage, page: 1 })).not.toThrow()
    expect(responses.get(ADMIN_SOURCE)).toEqual([{ requestId: REQUEST_ID, outcome: Outcome.Rejected, error: EntryError.Unavailable }])
  })

  it('still answers throttled', () => {
    for (let index = 0; index < REQUESTS_PER_WINDOW; index += 1) ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })
    expect(() => ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })).not.toThrow()
    expect(responses.get(PLAYER_SOURCE)?.at(-1)).toEqual({ requestId: REQUEST_ID, outcome: Outcome.Throttled })
  })

  it('lets nothing escape when the answer cannot be sent either', () => {
    bus.server().emitToClient = () => { throw new Error('player gone') }
    expect(() => send(ADMIN_SOURCE, { requestId: REQUEST_ID, kind: RequestKind.RecentRefusals })).not.toThrow()
  })
})

describe('request channel with a translation that throws', () => {
  beforeEach(() => {
    bus = createEventBus(createSerializationFake(EmptyTableShape.List))
    createRequestChannel({
      access, queue, identity, clock,
      translate: () => { throw new Error('locale broken') },
      control: createAccessControl(),
      transport: bus.server(),
      print: (line) => lines.push(line),
    })
  })

  it('still answers unavailable when the access service throws', () => {
    access.listPage = () => { throw new Error('state broken') }
    expect(() => ask(ADMIN_SOURCE, { kind: RequestKind.ListPage, page: 1 })).not.toThrow()
    expect(responses.get(ADMIN_SOURCE)).toEqual([{ requestId: REQUEST_ID, outcome: Outcome.Rejected, error: EntryError.Unavailable }])
  })

  it('still answers throttled', () => {
    for (let index = 0; index < REQUESTS_PER_WINDOW; index += 1) ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })
    expect(() => ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })).not.toThrow()
    expect(responses.get(PLAYER_SOURCE)?.at(-1)).toEqual({ requestId: REQUEST_ID, outcome: Outcome.Throttled })
  })
})

describe('request channel: guards', () => {
  it('ignores the console as a source of the network event', () => {
    send(CONSOLE_SOURCE, { requestId: REQUEST_ID, kind: RequestKind.ListPage, page: 1 })
    expect(access.calls).toEqual([])
    expect(responses.get(CONSOLE_SOURCE)).toEqual([])
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('(source)')
  })

  it('calls nothing for an invalid payload, and reports the rejection', () => {
    send(ADMIN_SOURCE, { requestId: REQUEST_ID, kind: RequestKind.AddEntry, identifier: LICENSE_IDENTIFIER, label: 'x'.repeat(33) })
    send(ADMIN_SOURCE, { requestId: REQUEST_ID, kind: 'dropTables' })
    expect(access.calls).toEqual([])
    expect(responses.get(ADMIN_SOURCE)).toEqual([])
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain(`event ${AccessEvent.Request} rejected (shape)`)
  })

  it('throttles the 21st request in 10 s, adminStatus included, with a single line', () => {
    for (let index = 0; index < REQUESTS_PER_WINDOW; index += 1) ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })
    expect(ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })).toEqual({ requestId: REQUEST_ID, outcome: Outcome.Throttled })
    expect(ask(PLAYER_SOURCE, { kind: RequestKind.ListPage, page: 1 })).toEqual({ requestId: REQUEST_ID, outcome: Outcome.Throttled })
    expect(lines.map((line) => decodeText(line))).toEqual([{ key: 'channel.throttled', params: { source: PLAYER_SOURCE } }])
    expect(ask(ADMIN_SOURCE, { kind: RequestKind.AdminStatus })?.outcome).toBe(Outcome.Done)
  })

  it('serves the player again once the window has passed', () => {
    for (let index = 0; index <= REQUESTS_PER_WINDOW; index += 1) ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })
    clock.advance(REQUEST_WINDOW_MS)
    expect(ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })?.outcome).toBe(Outcome.Done)
  })

  it('forgets the limit of a player who drops', () => {
    for (let index = 0; index <= REQUESTS_PER_WINDOW; index += 1) ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })
    setEventSource(PLAYER_SOURCE)
    events.emit(FivemEvent.PlayerDropped, 'Exiting')
    expect(ask(PLAYER_SOURCE, { kind: RequestKind.AdminStatus })?.outcome).toBe(Outcome.Done)
  })
})

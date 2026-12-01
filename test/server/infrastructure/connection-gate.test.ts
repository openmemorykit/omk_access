import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import english from '../../../locales/en.json'
import { AdmissionKind, type AdmissionDecision } from '../../../src/server/domain/admission-decision'
import { QueueJoinKind } from '../../../src/server/domain/queue/join'
import { AccessAce } from '../../../src/server/infrastructure/access-control'
import { createConnectionGate, GateEvent, UNREADABLE_ERROR, type GateServices } from '../../../src/server/infrastructure/connection-gate'
import { PLAYER_NAME_MAX_LENGTH } from '../../../src/shared'
import {
  decodeText,
  echoTranslate,
  FakeAccess,
  FakeFivemDeferrals,
  FakeQueue,
  FivemCallKind,
  installFivemEvents,
  nextTurn,
  OWN_RESOURCE,
  refusalTextOf,
  setEventSource,
  type FivemEvents,
} from '../../support/fake-fivem-connection'
import { LICENSE_IDENTIFIER } from '../../support/fake-ports'

const brokenFactories = vi.hoisted(() => ({ playerName: false, deferral: false }))

vi.mock('../../../src/server/infrastructure/player-identity', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../src/server/infrastructure/player-identity')>()
  return {
    ...original,
    displayablePlayerName: (raw: unknown) => {
      if (brokenFactories.playerName) throw new Error('name unreadable')
      return original.displayablePlayerName(raw)
    },
  }
})

vi.mock('../../../src/server/infrastructure/one-shot-deferral', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../src/server/infrastructure/one-shot-deferral')>()
  return {
    ...original,
    createOneShotDeferral: (...parts: Parameters<typeof original.createOneShotDeferral>) => {
      if (brokenFactories.deferral) throw new Error('deferral unavailable')
      return original.createOneShotDeferral(...parts)
    },
  }
})

const CONNECTING_SOURCE = 65_536
const OTHER_SOURCE = 65_539
const PLAYER_SOURCE = 7
const UNAVAILABLE: AdmissionDecision = { kind: AdmissionKind.Unavailable }
const CHECKING = echoTranslate('gate.checking')
const HOSTILE_NAME = `^1Bad\nName‮${'x'.repeat(300)}`

let events: FivemEvents
let access: FakeAccess
let queue: FakeQueue
let services: GateServices | null
let lines: string[]

beforeEach(() => {
  brokenFactories.playerName = false
  brokenFactories.deferral = false
  events = installFivemEvents()
  access = new FakeAccess()
  queue = new FakeQueue()
  services = { access, queue, refusalText: refusalTextOf, translate: echoTranslate }
  lines = []
  createConnectionGate(() => services, (line) => lines.push(line))
})

afterEach(() => events.restore())

function connect(source = CONNECTING_SOURCE, name: unknown = 'Alex', deferrals = new FakeFivemDeferrals()): FakeFivemDeferrals {
  setEventSource(source)
  events.emit(GateEvent.PlayerConnecting, name, () => undefined, deferrals)
  return deferrals
}

async function connectAndWait(source = CONNECTING_SOURCE, name: unknown = 'Alex'): Promise<FakeFivemDeferrals> {
  const deferrals = connect(source, name)
  await nextTurn()
  return deferrals
}

describe('connection gate: first turn', () => {
  it('registers the four events it serves', () => {
    expect([...events.handlers.keys()].sort()).toEqual([GateEvent.ResourceStop, GateEvent.PlayerConnecting, GateEvent.PlayerDropped, GateEvent.PlayerJoining].sort())
  })

  it('defers first, and answers nothing in the same turn', async () => {
    const deferrals = connect()
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Defer, args: [] }])
    await nextTurn()
    expect(deferrals.calls.map((call) => call.kind)).toEqual([FivemCallKind.Defer, FivemCallKind.Update, FivemCallKind.Done])
    expect(deferrals.updates()).toEqual([{ kind: FivemCallKind.Update, args: [CHECKING] }])
  })

  it('reads source before defer, and keeps that value when the global changes afterwards', async () => {
    const deferrals = new FakeFivemDeferrals()
    deferrals.defer = () => setEventSource(OTHER_SOURCE)
    access.profile = { identifier: LICENSE_IDENTIFIER, priorities: [] }
    connect(CONNECTING_SOURCE, 'Alex', deferrals)
    setEventSource(PLAYER_SOURCE)
    await nextTurn()
    expect(access.callsOf('checkConnection')).toEqual([[CONNECTING_SOURCE, 'Alex']])
    expect(access.callsOf('queueProfile')).toEqual([[CONNECTING_SOURCE]])
    expect(queue.joined.map((joined) => joined.source)).toEqual([CONNECTING_SOURCE])
  })

  it('neutralises and cuts a hostile name before the access service and the queue see it', async () => {
    await connectAndWait(CONNECTING_SOURCE, HOSTILE_NAME)
    const expected = '^ 1Bad Name xxxxxxxxxxxx'
    expect(expected).toHaveLength(PLAYER_NAME_MAX_LENGTH)
    expect(access.callsOf('checkConnection')).toEqual([[CONNECTING_SOURCE, expected]])
    expect(queue.joined[0]?.entrant.playerName).toBe(expected)
  })

  it('takes an empty name when FiveM gives none', async () => {
    await connectAndWait(CONNECTING_SOURCE, null)
    expect(access.callsOf('checkConnection')).toEqual([[CONNECTING_SOURCE, '']])
  })
})

describe('connection gate: whitelist decision', () => {
  it('refuses with the refusal text and the shown identifier, without calling the queue', async () => {
    const refused: AdmissionDecision = { kind: AdmissionKind.Refused, shownIdentifier: LICENSE_IDENTIFIER }
    access.decide = () => refused
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(refused)] }])
    expect(deferrals.dones()[0]?.args[0]).toContain(LICENSE_IDENTIFIER)
    expect(queue.joined).toEqual([])
    expect(queue.withdrawn).toEqual([])
  })

  it('refuses an unavailable decision with its text, without calling the queue', async () => {
    access.decide = () => UNAVAILABLE
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(UNAVAILABLE)] }])
    expect(queue.joined).toEqual([])
  })

  it.each<AdmissionDecision>([
    { kind: AdmissionKind.Admitted, matched: LICENSE_IDENTIFIER },
    { kind: AdmissionKind.Bypassed },
    { kind: AdmissionKind.Open },
  ])('sends a $kind player to the queue with the identifier and priorities of queueProfile', async (decision) => {
    access.decide = () => decision
    access.profile = { identifier: LICENSE_IDENTIFIER, priorities: ['vip', 'staff'] }
    await connectAndWait()
    expect(queue.joined).toEqual([{ source: CONNECTING_SOURCE, entrant: { identifier: LICENSE_IDENTIFIER, priorities: ['vip', 'staff'], playerName: 'Alex' } }])
  })

  it('refuses a decision of an unknown kind, without calling the queue (D5)', async () => {
    const unknown = { kind: 'maybe' } as unknown as AdmissionDecision
    access.decide = () => unknown
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(unknown)] }])
    expect(queue.joined).toEqual([])
  })

  it('refuses as unavailable when the decision throws, without calling the queue', async () => {
    access.decide = () => { throw new Error('^1broken\nstate') }
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(UNAVAILABLE)] }])
    expect(queue.joined).toEqual([])
    expect(queue.withdrawn).toEqual([])
    expect(lines).toHaveLength(1)
    expect(decodeText(lines[0])).toEqual({ key: 'gate.failed', params: { playerName: 'Alex', error: 'Error: ^ 1broken\nstate' } })
  })
})

describe('connection gate: an error that cannot be turned into text', () => {
  const unprintable = (): unknown => Object.create(null)

  it('still refuses, with one line, when the decision throws it', async () => {
    access.decide = () => { throw unprintable() }
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(UNAVAILABLE)] }])
    expect(lines.map((line) => decodeText(line))).toEqual([{ key: 'gate.failed', params: { playerName: 'Alex', error: UNREADABLE_ERROR } }])
  })

  it('writes one line when the queue throws it on a resource stop', () => {
    queue.stop = () => { throw unprintable() }
    expect(() => events.emit(GateEvent.ResourceStop, OWN_RESOURCE)).not.toThrow()
    expect(lines.map((line) => decodeText(line))).toEqual([{ key: 'gate.eventFailed', params: { event: GateEvent.ResourceStop, error: UNREADABLE_ERROR } }])
  })
})

describe('connection gate: queue answer', () => {
  it('lets the queue finish an entering player with a single done without text', async () => {
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [] }])
  })

  it('leaves a waiting player to the queue: its update, no done from the gate', async () => {
    queue.onJoin = (deferral) => {
      deferral.update('Queue: 2 of 3')
      return { kind: QueueJoinKind.Wait, position: 2, total: 3 }
    }
    const deferrals = await connectAndWait()
    expect(deferrals.updates().map((call) => call.args)).toEqual([[CHECKING], ['Queue: 2 of 3']])
    expect(deferrals.dones()).toEqual([])
  })

  it('passes the full queue text the queue gives', async () => {
    queue.onJoin = (deferral) => {
      deferral.done('The queue is full.')
      return { kind: QueueJoinKind.Full }
    }
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: ['The queue is full.'] }])
  })

  it('touches the deferral no more for an ignored player, and writes one line', async () => {
    queue.onJoin = () => ({ kind: QueueJoinKind.Ignored })
    const deferrals = await connectAndWait()
    expect(deferrals.calls.map((call) => call.kind)).toEqual([FivemCallKind.Defer, FivemCallKind.Update])
    expect(lines.map((line) => decodeText(line))).toEqual([{ key: 'gate.ignored', params: { playerName: 'Alex' } }])
  })

  it('withdraws the player, then refuses once, when join throws after an update', async () => {
    let donesAtWithdrawal: number | null = null
    let deferrals = new FakeFivemDeferrals()
    queue.withdraw = (source) => {
      donesAtWithdrawal = deferrals.dones().length
      queue.withdrawn.push(source)
    }
    queue.onJoin = (deferral) => {
      deferral.update('Queue: 1 of 1')
      throw new Error('queue broken')
    }
    deferrals = connect(CONNECTING_SOURCE, 'Alex', deferrals)
    await nextTurn()
    expect(queue.withdrawn).toEqual([CONNECTING_SOURCE])
    expect(donesAtWithdrawal).toBe(0)
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(UNAVAILABLE)] }])
  })

  it('neither withdraws nor answers again when join throws after done, and writes one line', async () => {
    queue.onJoin = (deferral) => {
      deferral.done()
      throw new Error('late failure')
    }
    const deferrals = await connectAndWait()
    expect(queue.withdrawn).toEqual([])
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [] }])
    expect(lines.map((line) => decodeText(line).key)).toEqual(['gate.failed'])
  })

  it('still refuses when the withdrawal throws too', async () => {
    queue.withdraw = () => { throw new Error('withdraw broken') }
    queue.onJoin = () => { throw new Error('queue broken') }
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(UNAVAILABLE)] }])
    expect(lines.map((line) => decodeText(line).key)).toEqual(['gate.failed', 'gate.failed'])
  })

  it('lets nothing escape when the connection is closed while refusing', async () => {
    access.decide = () => { throw new Error('broken state') }
    const deferrals = new FakeFivemDeferrals()
    deferrals.done = () => { throw new Error('connection closed') }
    connect(CONNECTING_SOURCE, 'Alex', deferrals)
    await nextTurn()
    expect(lines.map((line) => decodeText(line).key)).toEqual(['gate.failed', 'gate.failed'])
  })

  it('answers only once when FiveM throws on the refusal', async () => {
    access.decide = () => ({ kind: AdmissionKind.Refused, shownIdentifier: null })
    const deferrals = new FakeFivemDeferrals()
    let doneCalls = 0
    deferrals.done = () => {
      doneCalls += 1
      throw new Error('connection closed')
    }
    connect(CONNECTING_SOURCE, 'Alex', deferrals)
    await nextTurn()
    expect(doneCalls).toBe(1)
    expect(lines.map((line) => decodeText(line).key)).toEqual(['gate.failed'])
  })

  it('still refuses when the console itself throws', async () => {
    events.restore()
    events = installFivemEvents()
    createConnectionGate(() => services, () => { throw new Error('console closed') })
    access.decide = () => { throw new Error('broken state') }
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(UNAVAILABLE)] }])
  })

  it('refuses as unavailable when defer itself throws', async () => {
    const deferrals = new FakeFivemDeferrals()
    deferrals.defer = () => { throw new Error('no defer') }
    connect(CONNECTING_SOURCE, 'Alex', deferrals)
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(UNAVAILABLE)] }])
    await nextTurn()
    expect(access.calls).toEqual([])
  })
})

describe('connection gate: failures before defer (D5)', () => {
  it.each([
    { factory: 'displayablePlayerName', breakIt: () => void (brokenFactories.playerName = true), error: 'Error: name unreadable' },
    { factory: 'createOneShotDeferral', breakIt: () => void (brokenFactories.deferral = true), error: 'Error: deferral unavailable' },
  ])('refuses as unavailable on the next turn, with one line, when $factory throws', async ({ breakIt, error }) => {
    breakIt()
    const deferrals = new FakeFivemDeferrals()
    expect(() => connect(CONNECTING_SOURCE, 'Alex', deferrals)).not.toThrow()
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Defer, args: [] }])
    await nextTurn()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(UNAVAILABLE)] }])
    expect(access.calls).toEqual([])
    expect(queue.joined).toEqual([])
    expect(lines.map((line) => decodeText(line))).toEqual([{ key: 'gate.eventFailed', params: { event: GateEvent.PlayerConnecting, error } }])
  })

  it('refuses at once when defer throws too', () => {
    brokenFactories.deferral = true
    const deferrals = new FakeFivemDeferrals()
    deferrals.defer = () => { throw new Error('no defer') }
    connect(CONNECTING_SOURCE, 'Alex', deferrals)
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [refusalTextOf(UNAVAILABLE)] }])
  })

  it('lets nothing escape when the refusal throws as well', async () => {
    brokenFactories.playerName = true
    const deferrals = new FakeFivemDeferrals()
    deferrals.done = () => { throw new Error('connection closed') }
    connect(CONNECTING_SOURCE, 'Alex', deferrals)
    await nextTurn()
    expect(lines.map((line) => decodeText(line).key)).toEqual(['gate.eventFailed', 'gate.eventFailed'])
  })
})

describe('connection gate before the composition', () => {
  beforeEach(() => {
    services = null
  })

  it('refuses with the fixed English texts', async () => {
    const deferrals = await connectAndWait()
    expect(deferrals.updates()).toEqual([{ kind: FivemCallKind.Update, args: [english['gate.checking']] }])
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [english['refusal.unavailable']] }])
  })

  it('lets a player with omk_access.bypass in, without a queue', async () => {
    events.aces.set(CONNECTING_SOURCE, new Set([AccessAce.Bypass]))
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [] }])
  })

  it('writes its failure lines in English', async () => {
    const deferrals = new FakeFivemDeferrals()
    deferrals.update = () => { throw new Error('closed') }
    connect(CONNECTING_SOURCE, 'Alex', deferrals)
    await nextTurn()
    expect(lines).toEqual(['Connection check of Alex failed: Error: closed'])
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [english['refusal.unavailable']] }])
  })

  it('serves the services as soon as the composition gives them', async () => {
    connect()
    services = { access, queue, refusalText: refusalTextOf, translate: echoTranslate }
    await nextTurn()
    expect(queue.joined.map((joined) => joined.source)).toEqual([CONNECTING_SOURCE])
  })

  it('ignores the resource stop, the joining and the dropping of a player', () => {
    setEventSource(PLAYER_SOURCE)
    events.emit(GateEvent.ResourceStop, OWN_RESOURCE)
    events.emit(GateEvent.PlayerJoining, String(CONNECTING_SOURCE))
    events.emit(GateEvent.PlayerDropped, 'Exiting')
    expect(lines).toEqual([])
  })
})

describe('connection gate when reading the services throws', () => {
  beforeEach(() => {
    events.restore()
    events = installFivemEvents()
    createConnectionGate(() => { throw new Error('composition broken') }, (line) => lines.push(line))
  })

  it('refuses in English with one line, as before the composition', async () => {
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [english['refusal.unavailable']] }])
    expect(lines).toEqual(['Event playerConnecting failed: Error: composition broken'])
  })

  it('still lets a player with omk_access.bypass in', async () => {
    events.aces.set(CONNECTING_SOURCE, new Set([AccessAce.Bypass]))
    const deferrals = await connectAndWait()
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [] }])
  })

  it('refuses when defer throws too', () => {
    const deferrals = new FakeFivemDeferrals()
    deferrals.defer = () => { throw new Error('no defer') }
    connect(CONNECTING_SOURCE, 'Alex', deferrals)
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [english['refusal.unavailable']] }])
  })

  it('lets nothing escape from the queue events, with one line each', () => {
    setEventSource(PLAYER_SOURCE)
    expect(() => {
      events.emit(GateEvent.ResourceStop, OWN_RESOURCE)
      events.emit(GateEvent.PlayerJoining, String(CONNECTING_SOURCE))
      events.emit(GateEvent.PlayerDropped, 'Exiting')
    }).not.toThrow()
    expect(lines).toEqual([GateEvent.ResourceStop, GateEvent.PlayerJoining, GateEvent.PlayerDropped].map((event) => `Event ${event} failed: Error: composition broken`))
  })
})

describe('connection gate: resource stop (D22)', () => {
  it('stops the queue when the engine stops this resource', () => {
    events.emit(GateEvent.ResourceStop, OWN_RESOURCE)
    expect(queue.stopped).toBe(1)
  })

  it('takes an empty invoker for the engine', () => {
    events.invoker = ''
    events.emit(GateEvent.ResourceStop, OWN_RESOURCE)
    expect(queue.stopped).toBe(1)
  })

  it('ignores the stop of another resource', () => {
    events.emit(GateEvent.ResourceStop, 'omk_ui')
    expect(queue.stopped).toBe(0)
  })

  it('ignores a stop of this resource triggered by another resource', () => {
    events.invoker = 'omk_ui'
    events.emit(GateEvent.ResourceStop, OWN_RESOURCE)
    expect(queue.stopped).toBe(0)
  })

  it('writes one line when the queue fails to stop', () => {
    queue.stop = () => { throw new Error('stop broken') }
    events.emit(GateEvent.ResourceStop, OWN_RESOURCE)
    expect(lines.map((line) => decodeText(line))).toEqual([{ key: 'gate.eventFailed', params: { event: GateEvent.ResourceStop, error: 'Error: stop broken' } }])
  })
})

describe('connection gate: joining and dropping (C1)', () => {
  it('relays oldId, the temporary source, as a number, not the global source', () => {
    setEventSource(PLAYER_SOURCE)
    events.emit(GateEvent.PlayerJoining, '65537')
    expect(queue.playersJoined).toEqual([65_537])
  })

  it('ignores an oldId that is not a player source', () => {
    events.emit(GateEvent.PlayerJoining, undefined)
    events.emit(GateEvent.PlayerJoining, 'abc')
    expect(queue.playersJoined).toEqual([])
  })

  it('lets nothing escape when the queue fails on a joining player', () => {
    queue.playerJoined = () => { throw new Error('unknown source') }
    expect(() => events.emit(GateEvent.PlayerJoining, '65537')).not.toThrow()
    expect(lines.map((line) => decodeText(line).key)).toEqual(['gate.eventFailed'])
  })

  it('relays a dropped player to the queue with the identifier of queueProfile', () => {
    access.profile = { identifier: LICENSE_IDENTIFIER, priorities: ['vip'] }
    setEventSource(PLAYER_SOURCE)
    events.emit(GateEvent.PlayerDropped, 'Exiting')
    expect(access.callsOf('queueProfile')).toEqual([[PLAYER_SOURCE]])
    expect(queue.playersLeft).toEqual([LICENSE_IDENTIFIER])
  })

  it('ignores a drop without a player source', () => {
    setEventSource(0)
    events.emit(GateEvent.PlayerDropped, 'Exiting')
    expect(queue.playersLeft).toEqual([])
  })
})

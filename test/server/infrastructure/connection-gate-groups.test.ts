import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ConnectingGroups } from '../../../src/server/application/connecting-groups'
import type { ConnectingGroupLookup } from '../../../src/server/application/connecting-group-lookup'
import { AdmissionKind } from '../../../src/server/domain/admission-decision'
import { QueueJoinKind } from '../../../src/server/domain/queue/join'
import { createConnectionGate, type GateServices } from '../../../src/server/infrastructure/connection-gate'
import { FivemEvent } from '../../../src/server/infrastructure/fivem-events'
import { ManualClock } from '../../support/fake-ports'
import {
  decodeText,
  echoTranslate,
  FakeAccess,
  FakeFivemDeferrals,
  FakeQueue,
  FivemCallKind,
  installFivemEvents,
  nextTurn,
  refusalTextOf,
  setEventSource,
  type FivemEvents,
} from '../../support/fake-fivem-connection'

const CONNECTING_SOURCE = 65_536
const PLAYER_SOURCE = 7
const CHECKING = echoTranslate('gate.checking')

class FakeGroupLookup implements ConnectingGroupLookup {
  readonly lookedUp: number[] = []
  readonly forgotten: number[] = []
  isWanted = true
  wantedFailure: Error | null = null
  onForget: (source: number) => void = () => undefined
  private readonly pending: { resolve: () => void, reject: (error: unknown) => void }[] = []

  wanted(): boolean {
    if (this.wantedFailure !== null) throw this.wantedFailure
    return this.isWanted
  }

  lookUp(source: number): Promise<void> {
    this.lookedUp.push(source)
    return new Promise((resolve, reject) => { this.pending.push({ resolve, reject }) })
  }

  forget(source: number): void {
    this.forgotten.push(source)
    this.onForget(source)
  }

  finish(): void {
    this.pending.forEach((lookup) => { lookup.resolve() })
  }

  fail(error: Error): void {
    this.pending.forEach((lookup) => { lookup.reject(error) })
  }
}

let events: FivemEvents
let access: FakeAccess
let queue: FakeQueue
let groups: FakeGroupLookup
let lines: string[]

beforeEach(() => {
  events = installFivemEvents()
  access = new FakeAccess()
  queue = new FakeQueue()
  groups = new FakeGroupLookup()
  lines = []
  const services: GateServices = { access, queue, refusalText: refusalTextOf, translate: echoTranslate, groups }
  createConnectionGate(() => services, (line) => lines.push(line))
})

afterEach(() => events.restore())

async function connectAndWait(source = CONNECTING_SOURCE): Promise<FakeFivemDeferrals> {
  const deferrals = new FakeFivemDeferrals()
  setEventSource(source)
  events.emit(FivemEvent.PlayerConnecting, 'Alex', () => undefined, deferrals)
  await nextTurn()
  return deferrals
}

describe('connection gate: waiting for the framework group', () => {
  it('looks the group up after the whitelist and joins the queue only once it is known, the checking text still shown', async () => {
    const deferrals = await connectAndWait()
    expect(access.callsOf('checkConnection')).toHaveLength(1)
    expect(groups.lookedUp).toEqual([CONNECTING_SOURCE])
    expect(queue.joined).toEqual([])
    expect(deferrals.updates()).toEqual([{ kind: FivemCallKind.Update, args: [CHECKING] }])
    expect(deferrals.dones()).toEqual([])
    groups.finish()
    await nextTurn()
    expect(queue.joined.map((joined) => joined.source)).toEqual([CONNECTING_SOURCE])
    expect(access.callsOf('queueProfile')).toEqual([[CONNECTING_SOURCE]])
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [] }])
  })

  it('asks no group for a player refused by the whitelist', async () => {
    access.decide = () => ({ kind: AdmissionKind.Refused, shownIdentifier: null })
    await connectAndWait()
    expect(groups.lookedUp).toEqual([])
  })

  it('joins in the same turn, without a lookup, when the group is not wanted', async () => {
    groups.isWanted = false
    const deferrals = await connectAndWait()
    expect(groups.lookedUp).toEqual([])
    expect(queue.joined).toHaveLength(1)
    expect(deferrals.dones()).toHaveLength(1)
  })

  it('places a source without the level kept from an earlier connection once the group levels are no longer wanted', async () => {
    const remembered = new ConnectingGroups(new ManualClock())
    remembered.remember(CONNECTING_SOURCE, 'vip')
    groups.onForget = (source) => { remembered.forget(source) }
    access.queueProfile = (source) => {
      const level = remembered.keepLevelWhileQueued(source)
      return { identifier: null, priorities: level === null ? [] : [level] }
    }
    groups.isWanted = false
    await connectAndWait()
    expect(queue.joined.map((joined) => joined.entrant.priorities)).toEqual([[]])
  })

  it('still places the player, with one line, when the lookup fails', async () => {
    await connectAndWait()
    groups.fail(new Error('bridge down'))
    await nextTurn()
    expect(queue.joined).toHaveLength(1)
    expect(lines.map((line) => decodeText(line))).toEqual([{ key: 'gate.failed', params: { playerName: 'Alex', error: 'Error: bridge down' } }])
  })

  it('still places the player, with one line, when asking whether the group is wanted throws', async () => {
    groups.wantedFailure = new Error('convar broken')
    await connectAndWait()
    expect(queue.joined).toHaveLength(1)
    expect(lines.map((line) => decodeText(line).key)).toEqual(['gate.failed'])
  })
})

describe('connection gate: forgetting the group of a connection', () => {
  it('forgets the temporary source at playerJoining', () => {
    events.emit(FivemEvent.PlayerJoining, String(CONNECTING_SOURCE))
    expect(groups.forgotten).toEqual([CONNECTING_SOURCE])
    expect(queue.playersJoined).toEqual([CONNECTING_SOURCE])
  })

  it('forgets the source at playerDropped', () => {
    setEventSource(PLAYER_SOURCE)
    events.emit(FivemEvent.PlayerDropped, 'Exiting')
    expect(groups.forgotten).toEqual([PLAYER_SOURCE])
  })

  it('forgets the source when the player is withdrawn from the queue', async () => {
    groups.isWanted = false
    queue.onJoin = () => { throw new Error('join broken') }
    await connectAndWait()
    expect(queue.withdrawn).toEqual([CONNECTING_SOURCE])
    expect(groups.forgotten).toEqual([CONNECTING_SOURCE, CONNECTING_SOURCE])
  })

  it('forgets the source when the join throws after the deferral was already settled (t9 Nit 5)', async () => {
    groups.isWanted = false
    queue.onJoin = (deferral) => {
      deferral.done()
      throw new Error('join broken after done')
    }
    await connectAndWait()
    expect(groups.forgotten).toEqual([CONNECTING_SOURCE, CONNECTING_SOURCE])
  })

  it('forgets the source when the queue is full', async () => {
    groups.isWanted = false
    queue.onJoin = (deferral) => {
      deferral.done('full')
      return { kind: QueueJoinKind.Full }
    }
    await connectAndWait()
    expect(groups.forgotten).toEqual([CONNECTING_SOURCE, CONNECTING_SOURCE])
  })

  it('forgets the source only before the lookup, not again, while the player waits', async () => {
    groups.isWanted = false
    queue.onJoin = () => ({ kind: QueueJoinKind.Wait, position: 1, total: 1 })
    await connectAndWait()
    expect(groups.forgotten).toEqual([CONNECTING_SOURCE])
  })
})

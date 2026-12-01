import { beforeEach, describe, expect, it } from 'vitest'
import { waitingEntry } from '../../../../src/server/application/queue/join-queue'
import { QueueJoinKind } from '../../../../src/server/domain/queue/join'
import { EMPTY_QUEUE_STATE } from '../../../../src/server/domain/queue/queue-state'
import { LINE_WINDOW_MS } from '../../../../src/server/domain/repeated-lines'
import { QUEUE_MAX } from '../../../../src/shared'
import { LICENSE_IDENTIFIER } from '../../../support/shared-fixtures'
import {
  DeferralCallKind, FakeDeferral, aWaitingPlayer, createQueueHarness, decodeText, joinAs, serverFull, type QueueHarness,
} from '../../../support/fake-queue-ports'

let harness: QueueHarness

beforeEach(() => {
  harness = createQueueHarness()
  harness.service.setEnabled(true)
})

describe('join: direct entry', () => {
  it('enters an empty queue with a free place: done without text, place held', () => {
    const { deferral, result } = joinAs(harness, 7)
    expect(result).toEqual({ kind: QueueJoinKind.Enter })
    expect(deferral.calls).toEqual([{ kind: DeferralCallKind.Done, text: undefined, argumentCount: 0 }])
    expect(harness.service.status()).toMatchObject({ waiting: 0, admitting: 1, occupied: 1 })
  })

  it('does not throw, and gives back the place, when the done of a direct entry throws (M8)', () => {
    const deferral = new FakeDeferral()
    deferral.failing = true
    expect(harness.service.join(7, { identifier: null, playerName: 'Alex', priorities: [] }, deferral)).toEqual({ kind: QueueJoinKind.Enter })
    expect(deferral.dones()).toHaveLength(1)
    expect(harness.service.status()).toMatchObject({ waiting: 0, admitting: 0, occupied: 0 })
  })

  it('waits first of one in an empty queue when the server is full: update, no done', () => {
    serverFull(harness)
    const { deferral, result } = joinAs(harness, 7)
    expect(result).toEqual({ kind: QueueJoinKind.Wait, position: 1, total: 1 })
    expect(deferral.dones()).toEqual([])
    expect(deferral.updates().map((call) => decodeText(call.text))).toEqual([
      { key: 'queue.position', params: { position: 1, total: 1, level: '', waitedMs: 0, extra: '' } },
    ])
  })

  it('makes a newcomer wait behind a waiting player even with a free place, then admits in order', () => {
    serverFull(harness)
    const first = joinAs(harness, 1)
    harness.capacity.maxClientsValue = 3
    const second = joinAs(harness, 2)
    expect(second.result).toEqual({ kind: QueueJoinKind.Wait, position: 2, total: 2 })
    harness.ticker.fire()
    expect(first.deferral.dones()).toHaveLength(1)
    expect(second.deferral.dones()).toHaveLength(1)
    expect(harness.recheck.checked).toEqual([1, 2])
  })
})

describe('join: two simultaneous connections (I2)', () => {
  it('lets the first enter and keeps the second waiting, even after the first has loaded', () => {
    harness.capacity.maxClientsValue = 1
    const first = joinAs(harness, 1)
    const second = joinAs(harness, 2)
    expect(first.result).toEqual({ kind: QueueJoinKind.Enter })
    expect(second.result).toEqual({ kind: QueueJoinKind.Wait, position: 1, total: 1 })
    harness.service.playerJoined(1)
    harness.capacity.presentPlayersValue = 1
    harness.ticker.fire()
    expect(second.deferral.dones()).toEqual([])
    expect(harness.service.status()).toMatchObject({ waiting: 1, admitting: 0 })
  })
})

describe('join: one place per source and per identifier (I4)', () => {
  beforeEach(() => {
    serverFull(harness)
  })

  it('ignores a waiting source that joins again and never touches the new deferral', () => {
    joinAs(harness, 7)
    const again = joinAs(harness, 7)
    expect(again.result).toEqual({ kind: QueueJoinKind.Ignored })
    harness.ticker.fire()
    expect(again.deferral.calls).toEqual([])
    expect(harness.service.status().waiting).toBe(1)
  })

  it('ignores a source that is being admitted', () => {
    harness.capacity.presentPlayersValue = 0
    joinAs(harness, 7)
    const again = joinAs(harness, 7)
    expect(again.result).toEqual({ kind: QueueJoinKind.Ignored })
    expect(again.deferral.calls).toEqual([])
  })

  it('hands the place of the same identifier to the new source and ends the old connection once', () => {
    joinAs(harness, 1)
    const old = joinAs(harness, 2, { identifier: LICENSE_IDENTIFIER, playerName: 'Alex' })
    joinAs(harness, 3)
    const replacing = joinAs(harness, 9, { identifier: LICENSE_IDENTIFIER, playerName: 'Alex' })
    expect(replacing.result).toEqual({ kind: QueueJoinKind.Wait, position: 2, total: 3 })
    expect(old.deferral.dones().map((call) => decodeText(call.text).key)).toEqual(['queue.replaced'])
    harness.ticker.fire()
    expect(old.deferral.calls).toHaveLength(2)
    expect(replacing.deferral.updates()).toHaveLength(2)
    expect(harness.log.lines).toContainEqual(['replaced', 'Alex'])
    expect(harness.service.status().waiting).toBe(3)
  })

  it('still completes the join when the old deferral throws on its done', () => {
    const old = joinAs(harness, 2, { identifier: LICENSE_IDENTIFIER })
    old.deferral.failing = true
    const replacing = joinAs(harness, 9, { identifier: LICENSE_IDENTIFIER })
    expect(replacing.result).toEqual({ kind: QueueJoinKind.Wait, position: 1, total: 1 })
    expect(old.deferral.dones()).toHaveLength(1)
    harness.ticker.fire()
    expect(replacing.deferral.updates()).toHaveLength(2)
  })

  it('keeps two entries for two sources without an identifier', () => {
    joinAs(harness, 1)
    expect(joinAs(harness, 2).result).toEqual({ kind: QueueJoinKind.Wait, position: 2, total: 2 })
  })
})

describe('join: size', () => {
  it('refuses the 201st player with the queue.full text', () => {
    serverFull(harness)
    for (let source = 1; source <= QUEUE_MAX; source += 1) joinAs(harness, source)
    const late = joinAs(harness, 999, { playerName: 'Late' })
    expect(late.result).toEqual({ kind: QueueJoinKind.Full })
    expect(late.deferral.calls.map((call) => [call.kind, decodeText(call.text).key])).toEqual([[DeferralCallKind.Done, 'queue.full']])
    expect(harness.log.lines).toContainEqual(['full', 'Late'])
  })
})

describe('join: a failing update', () => {
  it('takes the player out of the queue, then throws, when its first update throws', () => {
    serverFull(harness)
    const deferral = new FakeDeferral()
    deferral.failingUpdates = true
    expect(() => harness.service.join(7, { identifier: null, playerName: 'Alex', priorities: [] }, deferral)).toThrow('update refused')
    harness.ticker.fire()
    expect(deferral.calls).toHaveLength(1)
    expect(harness.service.status().waiting).toBe(0)
  })
})

describe('join: a text that throws (risk 3)', () => {
  it.each(['queue.replaced', 'queue.position'] as const)('throws on %s before the state changes, and leaves the old deferral waiting', (key) => {
    serverFull(harness)
    const old = joinAs(harness, 2, { identifier: LICENSE_IDENTIFIER })
    harness.failingTexts.add(key)
    expect(() => joinAs(harness, 9, { identifier: LICENSE_IDENTIFIER })).toThrow(`text ${key} missing`)
    expect(harness.service.view(1).waiting.map((entry) => entry.playerName)).toEqual(['Player2'])
    expect(old.deferral.dones()).toEqual([])
    harness.failingTexts.clear()
    harness.ticker.fire()
    expect(old.deferral.updates()).toHaveLength(2)
  })
})

const FULL_LINE_KINDS: ReadonlySet<unknown> = new Set(['full', 'repeatedFull'])

describe('join: lines of a full queue (M12)', () => {
  it('writes one full line a minute, then the count of the others at the next tick', () => {
    serverFull(harness)
    for (let source = 1; source <= QUEUE_MAX; source += 1) joinAs(harness, source)
    joinAs(harness, 901, { playerName: 'Late1' })
    joinAs(harness, 902, { playerName: 'Late2' })
    joinAs(harness, 903, { playerName: 'Late3' })
    harness.clock.advance(LINE_WINDOW_MS)
    harness.ticker.fire()
    expect(harness.log.lines.filter(([kind]) => FULL_LINE_KINDS.has(kind))).toEqual([['full', 'Late1'], ['repeatedFull', 2]])
  })
})

describe('join: queue switched off', () => {
  it('enters by default, even with a full server', () => {
    const off = createQueueHarness()
    serverFull(off)
    const { deferral, result } = joinAs(off, 7)
    expect(result).toEqual({ kind: QueueJoinKind.Enter })
    expect(deferral.calls).toEqual([{ kind: DeferralCallKind.Done, text: undefined, argumentCount: 0 }])
    expect(off.service.status()).toMatchObject({ enabled: false, waiting: 0, admitting: 0 })
  })

  it('enters once switched off, even after 200 players waited', () => {
    serverFull(harness)
    for (let source = 1; source <= QUEUE_MAX; source += 1) joinAs(harness, source)
    harness.service.setEnabled(false)
    expect(joinAs(harness, 999).result).toEqual({ kind: QueueJoinKind.Enter })
  })
})

describe('waitingEntry', () => {
  it('finds the waiting entry of the source and throws when the source does not wait', () => {
    const outcome = { state: { ...EMPTY_QUEUE_STATE, waiting: [aWaitingPlayer({ source: 4 })] }, result: { kind: QueueJoinKind.Ignored }, replaced: null }
    expect(waitingEntry(outcome, 4).source).toBe(4)
    expect(() => waitingEntry(outcome, 5)).toThrow('queue: source 5 should be waiting')
  })
})

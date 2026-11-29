import { describe, expect, it } from 'vitest'
import { EMPTY_QUEUE_STATE, type QueueState } from '../../../../src/server/domain/queue/queue-state'
import { tick } from '../../../../src/server/domain/queue/tick'
import { ADMITTING_HOLD_MS, RECONNECT_GRACE_DEFAULT_MS } from '../../../../src/shared'
import { LICENSE_IDENTIFIER, OTHER_IDENTIFIER } from '../../../support/shared-fixtures'
import { START_MS, aWaitingPlayer } from '../../../support/fake-queue-ports'

const GRACE = RECONNECT_GRACE_DEFAULT_MS
const FULL = { capacity: 2, occupied: 2 }
const everybodyConnecting = (): boolean => true

function threeWaiting(): QueueState {
  return {
    ...EMPTY_QUEUE_STATE,
    waiting: [
      aWaitingPlayer({ source: 1, joinedAt: START_MS }),
      aWaitingPlayer({ source: 2, joinedAt: START_MS + 1000 }),
      aWaitingPlayer({ source: 3, joinedAt: START_MS + 2000 }),
    ],
  }
}

describe('tick: departures', () => {
  it('removes the sources that stopped connecting, out of the positions', () => {
    const outcome = tick(threeWaiting(), FULL, (source) => source !== 2, START_MS + 5000, GRACE)
    expect(outcome.removed).toEqual([2])
    expect(outcome.state.waiting.map((player) => player.source)).toEqual([1, 3])
    expect([...outcome.positions.keys()]).toEqual([1, 3])
  })
})

describe('tick: purges', () => {
  it('keeps an admission up to the hold and drops it one millisecond later', () => {
    const state = { ...EMPTY_QUEUE_STATE, admitting: new Map([[5, START_MS], [6, START_MS + 1]]) }
    const outcome = tick(state, FULL, everybodyConnecting, START_MS + ADMITTING_HOLD_MS + 1, GRACE)
    expect([...outcome.state.admitting]).toEqual([[6, START_MS + 1]])
  })

  it('keeps a departure up to the grace and drops it one millisecond later', () => {
    const state = { ...EMPTY_QUEUE_STATE, recentlyLeft: new Map([[LICENSE_IDENTIFIER, START_MS], [OTHER_IDENTIFIER, START_MS + 1]]) }
    const outcome = tick(state, FULL, everybodyConnecting, START_MS + GRACE + 1, GRACE)
    expect([...outcome.state.recentlyLeft]).toEqual([[OTHER_IDENTIFIER, START_MS + 1]])
  })

  it('drops every departure when the grace is zero', () => {
    const state = { ...EMPTY_QUEUE_STATE, recentlyLeft: new Map([[LICENSE_IDENTIFIER, START_MS]]) }
    expect(tick(state, FULL, everybodyConnecting, START_MS, 0).state.recentlyLeft.size).toBe(0)
  })
})

describe('tick: admissions and positions', () => {
  it('admits from the top while places are free and renumbers the rest', () => {
    const now = START_MS + 260_000
    const outcome = tick(threeWaiting(), { capacity: 3, occupied: 1 }, everybodyConnecting, now, GRACE)
    expect(outcome.admit).toEqual([1, 2])
    expect([...outcome.state.admitting]).toEqual([[1, now], [2, now]])
    expect(outcome.state.waiting.map((player) => player.source)).toEqual([3])
    expect([...outcome.positions]).toEqual([[3, { position: 1, total: 1, waitedMs: 258_000 }]])
  })

  it('admits nobody while the server is full and gives every position with its wait', () => {
    const now = START_MS + 10_000
    const outcome = tick(threeWaiting(), FULL, everybodyConnecting, now, GRACE)
    expect(outcome.admit).toEqual([])
    expect([...outcome.positions]).toEqual([
      [1, { position: 1, total: 3, waitedMs: 10_000 }],
      [2, { position: 2, total: 3, waitedMs: 9000 }],
      [3, { position: 3, total: 3, waitedMs: 8000 }],
    ])
  })

  it('admits nobody when more places are occupied than the capacity', () => {
    const outcome = tick(threeWaiting(), { capacity: 2, occupied: 5 }, everybodyConnecting, START_MS, GRACE)
    expect(outcome.admit).toEqual([])
    expect(outcome.state.waiting).toHaveLength(3)
  })

  it('gives the freed place of a departed player to the next one', () => {
    const outcome = tick(threeWaiting(), { capacity: 3, occupied: 2 }, (source) => source !== 1, START_MS, GRACE)
    expect(outcome.removed).toEqual([1])
    expect(outcome.admit).toEqual([2])
  })
})

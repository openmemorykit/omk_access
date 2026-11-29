import { describe, expect, it } from 'vitest'
import { QueueJoinKind, join } from '../../../../src/server/domain/queue/join'
import { EMPTY_QUEUE_STATE, type QueueState } from '../../../../src/server/domain/queue/queue-state'
import { QUEUE_MAX, RECONNECT_GRACE_DEFAULT_MS } from '../../../../src/shared'
import { LICENSE_IDENTIFIER, OTHER_IDENTIFIER } from '../../../support/shared-fixtures'
import { START_MS, aWaitingPlayer, identifierOf } from '../../../support/fake-queue-ports'

const GRACE = RECONNECT_GRACE_DEFAULT_MS
const FREE = { capacity: 2, occupied: 1 }
const FULL = { capacity: 2, occupied: 2 }

function stateWith(overrides: Partial<QueueState>): QueueState {
  return { ...EMPTY_QUEUE_STATE, ...overrides }
}

function fullQueue(): QueueState {
  const waiting = Array.from({ length: QUEUE_MAX }, (_, index) => aWaitingPlayer({ source: 100 + index, identifier: identifierOf(index), joinedAt: START_MS + index }))
  return stateWith({ waiting })
}

describe('join: direct entry', () => {
  it('enters when the queue is empty and a place is free, holding the place in admitting', () => {
    const outcome = join(EMPTY_QUEUE_STATE, aWaitingPlayer({ source: 7 }), FREE, START_MS, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Enter })
    expect(outcome.replaced).toBeNull()
    expect(outcome.state.waiting).toEqual([])
    expect([...outcome.state.admitting]).toEqual([[7, START_MS]])
  })

  it('waits first of one when the queue is empty and the server is full', () => {
    const outcome = join(EMPTY_QUEUE_STATE, aWaitingPlayer({ source: 7 }), FULL, START_MS, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Wait, position: 1, total: 1 })
    expect(outcome.state.waiting.map((player) => player.source)).toEqual([7])
    expect(outcome.state.admitting.size).toBe(0)
  })

  it('waits when a place is free but somebody already waits: nobody overtakes the queue', () => {
    const state = stateWith({ waiting: [aWaitingPlayer({ source: 1 })] })
    const outcome = join(state, aWaitingPlayer({ source: 2, joinedAt: START_MS + 1 }), FREE, START_MS + 1, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Wait, position: 2, total: 2 })
  })

  it('places a stronger level ahead of an earlier arrival and reports its position', () => {
    const state = stateWith({ waiting: [aWaitingPlayer({ source: 1, weight: 20 })] })
    const outcome = join(state, aWaitingPlayer({ source: 2, weight: 50, joinedAt: START_MS + 1 }), FULL, START_MS + 1, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Wait, position: 1, total: 2 })
    expect(outcome.state.waiting.map((player) => player.source)).toEqual([2, 1])
  })
})

describe('join: size', () => {
  it('refuses the 201st player with full and leaves the state unchanged', () => {
    const state = fullQueue()
    const outcome = join(state, aWaitingPlayer({ source: 7 }), FULL, START_MS, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Full })
    expect(outcome.state).toBe(state)
  })
})

describe('join: one place per source and per identifier', () => {
  it('ignores a source that already waits', () => {
    const state = stateWith({ waiting: [aWaitingPlayer({ source: 7 })] })
    const outcome = join(state, aWaitingPlayer({ source: 7, joinedAt: START_MS + 5 }), FULL, START_MS + 5, GRACE)
    expect(outcome).toEqual({ state, result: { kind: QueueJoinKind.Ignored }, replaced: null })
    expect(outcome.state).toBe(state)
  })

  it('ignores a source that is already being admitted', () => {
    const state = stateWith({ admitting: new Map([[7, START_MS]]) })
    const outcome = join(state, aWaitingPlayer({ source: 7 }), FREE, START_MS, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Ignored })
    expect(outcome.state).toBe(state)
  })

  it('hands the entry of the same identifier to the new source, keeping arrival, return and position', () => {
    const state = stateWith({
      waiting: [
        aWaitingPlayer({ source: 1, identifier: OTHER_IDENTIFIER, weight: 50 }),
        aWaitingPlayer({ source: 2, identifier: LICENSE_IDENTIFIER, joinedAt: START_MS + 1, returning: false }),
        aWaitingPlayer({ source: 3, joinedAt: START_MS + 2 }),
      ],
    })
    const outcome = join(state, aWaitingPlayer({ source: 9, identifier: LICENSE_IDENTIFIER, playerName: 'Sam', joinedAt: START_MS + 60_000 }), FULL, START_MS + 60_000, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Wait, position: 2, total: 3 })
    expect(outcome.replaced).toBe(2)
    expect(outcome.state.waiting.map((player) => player.source)).toEqual([1, 9, 3])
    expect(outcome.state.waiting[1]).toEqual(aWaitingPlayer({ source: 9, identifier: LICENSE_IDENTIFIER, playerName: 'Sam', joinedAt: START_MS + 1 }))
  })

  it('replaces even when the queue is full, since the entry count does not grow', () => {
    const state = fullQueue()
    const outcome = join(state, aWaitingPlayer({ source: 7, identifier: identifierOf(5) }), FULL, START_MS, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Wait, position: 6, total: QUEUE_MAX })
    expect(outcome.replaced).toBe(105)
  })

  it('keeps the return of the replaced entry', () => {
    const state = stateWith({ waiting: [aWaitingPlayer({ source: 1 }), aWaitingPlayer({ source: 2, identifier: LICENSE_IDENTIFIER, returning: true, joinedAt: START_MS + 1 })] })
    const outcome = join(state, aWaitingPlayer({ source: 9, identifier: LICENSE_IDENTIFIER }), FULL, START_MS + 9, GRACE)
    expect(outcome.state.waiting[0]).toMatchObject({ source: 9, returning: true })
  })

  it('keeps two entries for two sources without an identifier', () => {
    const state = stateWith({ waiting: [aWaitingPlayer({ source: 1, identifier: null })] })
    const outcome = join(state, aWaitingPlayer({ source: 2, identifier: null }), FULL, START_MS, GRACE)
    expect(outcome.replaced).toBeNull()
    expect(outcome.state.waiting.map((player) => player.source)).toEqual([1, 2])
  })
})

describe('join: return after a crash', () => {
  const leftState = stateWith({
    waiting: [aWaitingPlayer({ source: 1, weight: 100, levelName: 'staff' })],
    recentlyLeft: new Map([[LICENSE_IDENTIFIER, START_MS]]),
  })

  it('heads the queue within the grace and consumes the return', () => {
    const outcome = join(leftState, aWaitingPlayer({ source: 2, identifier: LICENSE_IDENTIFIER, joinedAt: START_MS + GRACE }), FULL, START_MS + GRACE, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Wait, position: 1, total: 2 })
    expect(outcome.state.waiting[0]).toMatchObject({ source: 2, returning: true })
    expect(outcome.state.recentlyLeft.has(LICENSE_IDENTIFIER)).toBe(false)
  })

  it('takes an ordinary place once the grace has run out', () => {
    const now = START_MS + GRACE + 1
    const outcome = join(leftState, aWaitingPlayer({ source: 2, identifier: LICENSE_IDENTIFIER, joinedAt: now }), FULL, now, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Wait, position: 2, total: 2 })
    expect(outcome.state.waiting[1]).toMatchObject({ source: 2, returning: false })
  })

  it('never heads the queue when the grace is zero', () => {
    const outcome = join(leftState, aWaitingPlayer({ source: 2, identifier: LICENSE_IDENTIFIER }), FULL, START_MS, 0)
    expect(outcome.state.waiting[1]).toMatchObject({ source: 2, returning: false })
  })

  it('never heads the queue without an identifier', () => {
    const outcome = join(leftState, aWaitingPlayer({ source: 2, identifier: null }), FULL, START_MS, GRACE)
    expect(outcome.state.waiting[1]).toMatchObject({ source: 2, returning: false })
    expect(outcome.state.recentlyLeft).toBe(leftState.recentlyLeft)
  })

  it('consumes the return on a direct entry too', () => {
    const state = stateWith({ recentlyLeft: new Map([[LICENSE_IDENTIFIER, START_MS]]) })
    const outcome = join(state, aWaitingPlayer({ source: 2, identifier: LICENSE_IDENTIFIER }), FREE, START_MS, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Enter })
    expect(outcome.state.recentlyLeft.size).toBe(0)
  })

  it('keeps the return when the queue is full', () => {
    const state = { ...fullQueue(), recentlyLeft: new Map([[LICENSE_IDENTIFIER, START_MS]]) }
    const outcome = join(state, aWaitingPlayer({ source: 2, identifier: LICENSE_IDENTIFIER }), FULL, START_MS, GRACE)
    expect(outcome.result).toEqual({ kind: QueueJoinKind.Full })
    expect(outcome.state.recentlyLeft.has(LICENSE_IDENTIFIER)).toBe(true)
  })
})

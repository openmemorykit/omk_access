import { describe, expect, it } from 'vitest'
import { EMPTY_QUEUE_STATE } from '../../../../src/server/domain/queue/queue-state'
import { refreshLevels } from '../../../../src/server/domain/queue/refresh-levels'
import { START_MS, aWaitingPlayer } from '../../../support/fake-queue-ports'

describe('refreshLevels', () => {
  const state = {
    ...EMPTY_QUEUE_STATE,
    admitting: new Map([[9, START_MS]]),
    recentlyLeft: new Map([['license:x', START_MS]]),
    waiting: [
      aWaitingPlayer({ source: 1, joinedAt: START_MS, returning: true }),
      aWaitingPlayer({ source: 2, joinedAt: START_MS + 1000, weight: 50, levelName: 'vip' }),
    ],
  }

  it('applies the level read for each player, reorders, and keeps arrival time and return mark', () => {
    const next = refreshLevels(state, (player) => (player.source === 2 ? { weight: 100, levelName: 'staff' } : { weight: 0, levelName: null }))
    expect(next.waiting.map((player) => [player.source, player.weight, player.levelName, player.joinedAt, player.returning])).toEqual([
      [1, 0, null, START_MS, true],
      [2, 100, 'staff', START_MS + 1000, false],
    ])
  })

  it('reorders by weight among players who are not returning', () => {
    const plain = { ...state, waiting: state.waiting.map((player) => ({ ...player, returning: false })) }
    const next = refreshLevels(plain, (player) => ({ weight: player.source === 1 ? 10 : 5, levelName: null }))
    expect(next.waiting.map((player) => player.source)).toEqual([1, 2])
    const flipped = refreshLevels(plain, (player) => ({ weight: player.source === 1 ? 1 : 5, levelName: null }))
    expect(flipped.waiting.map((player) => player.source)).toEqual([2, 1])
  })

  it('keeps a player unchanged when nothing is read for them, and leaves the other maps alone', () => {
    const next = refreshLevels(state, () => null)
    expect(next.waiting).toEqual(state.waiting)
    expect(next.admitting).toBe(state.admitting)
    expect(next.recentlyLeft).toBe(state.recentlyLeft)
  })
})

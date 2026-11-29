import { describe, expect, it } from 'vitest'
import { comparePassage, inPassageOrder, orderKey } from '../../../../src/server/domain/queue/order'
import { START_MS, aWaitingPlayer } from '../../../support/fake-queue-ports'

describe('orderKey', () => {
  it('ranks by return after a crash, then weight, then arrival', () => {
    expect(orderKey(aWaitingPlayer({ returning: true, weight: 50, joinedAt: 10 }))).toEqual([1, 50, -10])
    expect(orderKey(aWaitingPlayer({ returning: false, weight: 0, joinedAt: 20 }))).toEqual([0, 0, -20])
  })
})

describe('passage order', () => {
  it('puts a player back after a crash ahead of a staff player who arrived first', () => {
    const staff = aWaitingPlayer({ source: 1, weight: 100, levelName: 'staff', joinedAt: START_MS })
    const returning = aWaitingPlayer({ source: 2, returning: true, joinedAt: START_MS + 1000 })
    expect(inPassageOrder([staff, returning]).map((player) => player.source)).toEqual([2, 1])
  })

  it('puts a weight 50 player ahead of a weight 20 player who arrived first', () => {
    const support = aWaitingPlayer({ source: 1, weight: 20, joinedAt: START_MS })
    const vip = aWaitingPlayer({ source: 2, weight: 50, joinedAt: START_MS + 1000 })
    expect(inPassageOrder([support, vip]).map((player) => player.source)).toEqual([2, 1])
  })

  it('lets the first arrival pass at equal weight', () => {
    const later = aWaitingPlayer({ source: 1, weight: 20, joinedAt: START_MS + 1000 })
    const earlier = aWaitingPlayer({ source: 2, weight: 20, joinedAt: START_MS })
    expect(inPassageOrder([later, earlier]).map((player) => player.source)).toEqual([2, 1])
  })

  it('puts a player without a level behind any level', () => {
    const none = aWaitingPlayer({ source: 1, weight: 0, joinedAt: START_MS })
    const lowest = aWaitingPlayer({ source: 2, weight: 1, joinedAt: START_MS + 1000 })
    expect(inPassageOrder([none, lowest]).map((player) => player.source)).toEqual([2, 1])
  })

  it('keeps the given order when the keys are equal and leaves the input untouched', () => {
    const first = aWaitingPlayer({ source: 1 })
    const second = aWaitingPlayer({ source: 2 })
    const input = [first, second]
    expect(comparePassage(first, second)).toBe(0)
    expect(inPassageOrder(input)).toEqual([first, second])
    expect(input).toEqual([first, second])
  })
})

import { describe, expect, it } from 'vitest'
import { playerJoined } from '../../../../src/server/domain/queue/player-joined'
import { playerLeft } from '../../../../src/server/domain/queue/player-left'
import { EMPTY_QUEUE_STATE, type QueueState } from '../../../../src/server/domain/queue/queue-state'
import { withdraw } from '../../../../src/server/domain/queue/withdraw'
import { LICENSE_IDENTIFIER } from '../../../support/shared-fixtures'
import { START_MS, aWaitingPlayer } from '../../../support/fake-queue-ports'

const state: QueueState = {
  waiting: [aWaitingPlayer({ source: 1 }), aWaitingPlayer({ source: 2 })],
  admitting: new Map([[5, START_MS], [6, START_MS]]),
  recentlyLeft: new Map(),
}

describe('playerJoined', () => {
  it('takes the temporary source out of admitting', () => {
    expect([...playerJoined(state, 5).admitting.keys()]).toEqual([6])
  })

  it('leaves the state unchanged for an unknown source', () => {
    expect(playerJoined(state, 9)).toBe(state)
  })
})

describe('playerLeft', () => {
  it('remembers when the identifier left', () => {
    expect([...playerLeft(EMPTY_QUEUE_STATE, LICENSE_IDENTIFIER, START_MS).recentlyLeft]).toEqual([[LICENSE_IDENTIFIER, START_MS]])
  })
})

describe('withdraw', () => {
  it('takes a waiting source out of the queue', () => {
    const next = withdraw(state, 1)
    expect(next.waiting.map((player) => player.source)).toEqual([2])
    expect(next.admitting).toEqual(state.admitting)
  })

  it('gives back the place of a source being admitted', () => {
    const next = withdraw(state, 5)
    expect([...next.admitting.keys()]).toEqual([6])
    expect(next.waiting).toEqual(state.waiting)
  })

  it('leaves the state unchanged for an unknown source', () => {
    expect(withdraw(state, 9)).toBe(state)
  })
})

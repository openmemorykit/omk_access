import { afterEach, describe, expect, it, vi } from 'vitest'
import { capacityOf } from '../../../../src/server/domain/queue/capacity'
import { occupiedPlaces } from '../../../../src/server/domain/queue/held-places'
import { join } from '../../../../src/server/domain/queue/join'
import { playerJoined } from '../../../../src/server/domain/queue/player-joined'
import { playerLeft } from '../../../../src/server/domain/queue/player-left'
import { queuePageOf } from '../../../../src/server/domain/queue/queue-page'
import { EMPTY_QUEUE_STATE } from '../../../../src/server/domain/queue/queue-state'
import { strongestLevel } from '../../../../src/server/domain/queue/strongest-level'
import { tick } from '../../../../src/server/domain/queue/tick'
import { withdraw } from '../../../../src/server/domain/queue/withdraw'
import { LICENSE_IDENTIFIER } from '../../../support/shared-fixtures'
import { START_MS, aWaitingPlayer } from '../../../support/fake-queue-ports'

function forbid(): never {
  throw new Error('the queue domain read a clock or randomness')
}

describe('queue domain purity', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reads no clock and no randomness', () => {
    vi.spyOn(Date, 'now').mockImplementation(forbid)
    vi.spyOn(performance, 'now').mockImplementation(forbid)
    vi.spyOn(Math, 'random').mockImplementation(forbid)
    const room = { capacity: capacityOf(1, null), occupied: occupiedPlaces(EMPTY_QUEUE_STATE, 0, START_MS) }
    const entered = join(EMPTY_QUEUE_STATE, aWaitingPlayer({ source: 1 }), room, START_MS, 1000).state
    const waiting = join(entered, aWaitingPlayer({ source: 2, weight: strongestLevel(['vip'], [{ name: 'vip', weight: 50 }]).weight }), { capacity: 1, occupied: 1 }, START_MS, 1000).state
    const joined = playerJoined(playerLeft(waiting, LICENSE_IDENTIFIER, START_MS), 1)
    const ticked = tick(joined, { capacity: 1, occupied: 0 }, () => true, START_MS + 5000, 1000)
    expect(ticked.admit).toEqual([2])
    expect(queuePageOf(withdraw(ticked.state, 2).waiting, 1, START_MS).total).toBe(0)
  })
})

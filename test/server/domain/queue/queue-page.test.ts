import { describe, expect, it } from 'vitest'
import { queuePageOf } from '../../../../src/server/domain/queue/queue-page'
import { PAGE_SIZE } from '../../../../src/shared'
import { START_MS, aWaitingPlayer } from '../../../support/fake-queue-ports'

const players = Array.from({ length: 120 }, (_, index) => aWaitingPlayer({ source: index + 1, playerName: `Player${index + 1}`, joinedAt: START_MS + index }))

describe('queuePageOf', () => {
  it('cuts 120 players into 3 pages, numbering positions across pages', () => {
    const page = queuePageOf(players, 2, START_MS + 1000)
    expect(page).toMatchObject({ page: 2, pageCount: 3, total: 120 })
    expect(page.waiting).toHaveLength(PAGE_SIZE)
    expect(page.waiting[0]).toEqual({ position: 51, playerName: 'Player51', levelName: null, waitedMs: 950 })
  })

  it('brings page 4 back to the last page', () => {
    const page = queuePageOf(players, 4, START_MS)
    expect(page).toMatchObject({ page: 3, pageCount: 3 })
    expect(page.waiting.map((entry) => entry.position)).toEqual(Array.from({ length: 20 }, (_, index) => 101 + index))
  })

  it('brings a page below 1 back to the first page', () => {
    expect(queuePageOf(players, 0, START_MS).page).toBe(1)
  })

  it('shows page 1 of 1 for an empty queue', () => {
    expect(queuePageOf([], 3, START_MS)).toEqual({ page: 1, pageCount: 1, total: 0, waiting: [] })
  })

  it('shows the level name of a waiting player', () => {
    const page = queuePageOf([aWaitingPlayer({ levelName: 'vip', weight: 50 })], 1, START_MS)
    expect(page.waiting[0]?.levelName).toBe('vip')
  })
})

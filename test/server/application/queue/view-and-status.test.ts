import { beforeEach, describe, expect, it } from 'vitest'
import { createQueueHarness, joinAs, serverFull, type QueueHarness } from '../../../support/fake-queue-ports'

let harness: QueueHarness

beforeEach(() => {
  harness = createQueueHarness()
  harness.service.setEnabled(true)
})

describe('administration view (D26)', () => {
  it('cuts 120 waiting players into 3 pages and brings page 4 back to the third', () => {
    serverFull(harness, 48)
    for (let source = 1; source <= 120; source += 1) joinAs(harness, source, { priorities: source === 120 ? ['vip'] : [] })
    harness.clock.advance(1000)
    const first = harness.service.view(1)
    expect(first).toMatchObject({ enabled: true, capacity: 48, occupied: 48, page: 1, pageCount: 3, total: 120 })
    expect(first.waiting[0]).toEqual({ position: 1, playerName: 'Player120', levelName: 'vip', waitedMs: 1000 })
    expect(harness.service.view(4)).toMatchObject({ page: 3, pageCount: 3 })
    expect(harness.service.view(4).waiting).toHaveLength(20)
  })

  it('shows page 1 of 1 for an empty queue', () => {
    expect(harness.service.view(2)).toEqual({ enabled: true, capacity: 48, occupied: 0, page: 1, pageCount: 1, total: 0, waiting: [] })
  })
})

describe('status', () => {
  it('reports the switch, the places, the counts and the configured levels', () => {
    harness.capacity.maxClientsValue = 2
    harness.capacity.presentPlayersValue = 1
    joinAs(harness, 1)
    joinAs(harness, 2)
    expect(harness.service.status()).toEqual({
      enabled: true, capacity: 2, occupied: 2, waiting: 1, admitting: 1, levels: harness.config.levelsValue,
    })
  })
})

import { describe, expect, it } from 'vitest'
import { capacityOf } from '../../../../src/server/domain/queue/capacity'
import { heldAdmissions, occupiedPlaces } from '../../../../src/server/domain/queue/held-places'
import { EMPTY_QUEUE_STATE } from '../../../../src/server/domain/queue/queue-state'
import { ADMITTING_HOLD_MS, QUEUE_SLOTS_MAX } from '../../../../src/shared'
import { START_MS } from '../../../support/fake-queue-ports'

describe('capacityOf', () => {
  it('takes the smaller of sv_maxclients and the queue slots', () => {
    expect(capacityOf(48, 1)).toBe(1)
    expect(capacityOf(10, 32)).toBe(10)
    expect(capacityOf(4096, QUEUE_SLOTS_MAX)).toBe(QUEUE_SLOTS_MAX)
  })

  it('falls back to sv_maxclients without slots', () => {
    expect(capacityOf(48, null)).toBe(48)
  })

  it.each([0, QUEUE_SLOTS_MAX + 1, 1.5, Number.NaN])('falls back to sv_maxclients for slots %s', (slots) => {
    expect(capacityOf(48, slots)).toBe(48)
  })
})

describe('held places', () => {
  const state = { ...EMPTY_QUEUE_STATE, admitting: new Map([[5, START_MS], [6, START_MS + 10]]) }

  it('counts admissions up to the hold, and not one millisecond later', () => {
    expect(heldAdmissions(state, START_MS + ADMITTING_HOLD_MS)).toBe(2)
    expect(heldAdmissions(state, START_MS + ADMITTING_HOLD_MS + 1)).toBe(1)
  })

  it('adds the held admissions to the present players', () => {
    expect(occupiedPlaces(state, 3, START_MS)).toBe(5)
    expect(occupiedPlaces(EMPTY_QUEUE_STATE, 3, START_MS)).toBe(3)
  })
})

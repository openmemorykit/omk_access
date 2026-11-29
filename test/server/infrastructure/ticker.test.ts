import { afterEach, describe, expect, it, vi } from 'vitest'
import { createIntervalTicker } from '../../../src/server/infrastructure/ticker'

afterEach(() => vi.useRealTimers())

describe('interval ticker', () => {
  it('runs the task at each interval, never before the first one', () => {
    vi.useFakeTimers()
    const task = vi.fn()
    createIntervalTicker().every(5000, task)
    vi.advanceTimersByTime(4999)
    expect(task).not.toHaveBeenCalled()
    vi.advanceTimersByTime(10_001)
    expect(task).toHaveBeenCalledTimes(3)
  })
})

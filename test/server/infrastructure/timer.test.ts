import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTimeoutTimer } from '../../../src/server/infrastructure/timer'

afterEach(() => vi.useRealTimers())

describe('timeout timer', () => {
  it('runs the task once the time has passed, never before', () => {
    vi.useFakeTimers()
    const task = vi.fn()
    createTimeoutTimer().after(1000, task)
    vi.advanceTimersByTime(999)
    expect(task).not.toHaveBeenCalled()
    vi.advanceTimersByTime(10_000)
    expect(task).toHaveBeenCalledTimes(1)
  })

  it('never runs a task that was cancelled', () => {
    vi.useFakeTimers()
    const task = vi.fn()
    const cancel = createTimeoutTimer().after(1000, task)
    cancel()
    vi.advanceTimersByTime(1000)
    expect(task).not.toHaveBeenCalled()
  })
})

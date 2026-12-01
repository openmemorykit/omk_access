import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTimeoutRequestTimer } from '../../../src/client/infrastructure/request-timer'

afterEach(() => vi.useRealTimers())

describe('timeout request timer', () => {
  it('runs the task once the time has passed, never before', () => {
    vi.useFakeTimers()
    const task = vi.fn()
    createTimeoutRequestTimer().after(5000, task)
    vi.advanceTimersByTime(4999)
    expect(task).not.toHaveBeenCalled()
    vi.advanceTimersByTime(10_000)
    expect(task).toHaveBeenCalledTimes(1)
  })

  it('never runs a task that was cancelled', () => {
    vi.useFakeTimers()
    const task = vi.fn()
    const cancel = createTimeoutRequestTimer().after(5000, task)
    cancel()
    vi.advanceTimersByTime(5000)
    expect(task).not.toHaveBeenCalled()
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServerClock } from '../../../src/server/infrastructure/clock'

afterEach(() => vi.useRealTimers())

describe('server clock', () => {
  it('reads milliseconds since the epoch', () => {
    vi.useFakeTimers({ now: 1_764_000_000_123 })
    expect(createServerClock().now()).toBe(1_764_000_000_123)
  })
})

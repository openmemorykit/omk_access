import type { Clock } from '../application/ports'

export function createServerClock(): Clock {
  return { now: () => Date.now() }
}

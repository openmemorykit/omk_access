import type { Ticker } from '../application/queue/ports'

export function createIntervalTicker(): Ticker {
  return {
    every(milliseconds, task) {
      setInterval(task, milliseconds)
    },
  }
}

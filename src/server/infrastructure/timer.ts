import type { Timer } from '../application/ports'

export function createTimeoutTimer(): Timer {
  return {
    after(milliseconds, task) {
      const timeout = setTimeout(task, milliseconds)
      return () => clearTimeout(timeout)
    },
  }
}

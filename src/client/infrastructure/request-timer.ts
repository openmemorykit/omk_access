import type { RequestTimer } from './access-server'

export function createTimeoutRequestTimer(): RequestTimer {
  return {
    after(milliseconds, task) {
      const timeout = setTimeout(task, milliseconds)
      return () => clearTimeout(timeout)
    },
  }
}

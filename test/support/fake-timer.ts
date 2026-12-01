import type { Timer } from '../../src/server/application/ports'

interface PendingTask {
  readonly dueAt: number
  readonly task: () => void
  cancelled: boolean
}

export interface FakeTimer extends Timer {
  readonly delays: readonly number[]
  pending(): number
  advance(milliseconds: number): void
}

export function createFakeTimer(): FakeTimer {
  const delays: number[] = []
  let tasks: PendingTask[] = []
  let elapsed = 0
  return {
    delays,
    after(milliseconds, task) {
      delays.push(milliseconds)
      const pendingTask: PendingTask = { dueAt: elapsed + milliseconds, task, cancelled: false }
      tasks.push(pendingTask)
      return () => { pendingTask.cancelled = true }
    },
    pending: () => tasks.filter((pendingTask) => !pendingTask.cancelled).length,
    advance(milliseconds) {
      elapsed += milliseconds
      const due = tasks.filter((pendingTask) => !pendingTask.cancelled && pendingTask.dueAt <= elapsed)
      tasks = tasks.filter((pendingTask) => !pendingTask.cancelled && pendingTask.dueAt > elapsed)
      due.forEach((pendingTask) => pendingTask.task())
    },
  }
}

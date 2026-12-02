import type { Timer } from '../../src/server/application/ports'

interface PendingTask {
  readonly dueAt: number
  readonly armedOrder: number
  readonly task: () => void
  cancelled: boolean
}

export interface FakeTimer extends Timer {
  readonly delays: readonly number[]
  pending(): number
  advance(milliseconds: number): void
}

function earliestFirst(first: PendingTask, second: PendingTask): number {
  return first.dueAt - second.dueAt || first.armedOrder - second.armedOrder
}

export function createFakeTimer(): FakeTimer {
  const delays: number[] = []
  let tasks: PendingTask[] = []
  let now = 0
  const armed = (): PendingTask[] => tasks.filter((pendingTask) => !pendingTask.cancelled)
  const nextDue = (until: number): PendingTask | undefined => armed().filter((pendingTask) => pendingTask.dueAt <= until).sort(earliestFirst)[0]
  return {
    delays,
    after(milliseconds, task) {
      delays.push(milliseconds)
      const pendingTask: PendingTask = { dueAt: now + milliseconds, armedOrder: delays.length, task, cancelled: false }
      tasks.push(pendingTask)
      return () => { pendingTask.cancelled = true }
    },
    pending: () => armed().length,
    advance(milliseconds) {
      const until = now + milliseconds
      for (let due = nextDue(until); due !== undefined; due = nextDue(until)) {
        now = due.dueAt
        tasks = tasks.filter((pendingTask) => pendingTask !== due)
        due.task()
      }
      now = until
    },
  }
}

import { finishDeferral } from './deferral-calls'
import type { QueueContext } from './queue-memory'

export function setQueueEnabled(context: QueueContext, enabled: boolean): void {
  const { memory } = context
  if (!enabled) memory.emptyAndTakeDeferrals().forEach((deferral) => { finishDeferral(deferral) })
  memory.switchTo(enabled)
}

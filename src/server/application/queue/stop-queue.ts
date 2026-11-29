import { finishDeferral } from './deferral-calls'
import type { QueueContext } from './queue-memory'
import { QueueText } from './queue-texts'

export function stopQueue(context: QueueContext): void {
  const { ports, memory } = context
  const text = ports.translate(QueueText.Restarted)
  const waiting = memory.emptyAndTakeDeferrals()
  memory.switchTo(false)
  waiting.forEach((deferral) => { finishDeferral(deferral, text) })
  ports.log.restarted(waiting.length)
}

import { finishDeferral } from './deferral-calls'
import type { QueuePorts } from './ports'
import type { QueueContext } from './queue-memory'
import { QueueText } from './queue-texts'
import { unavailableRefusal } from './unavailable-refusal'

function restartedText(ports: QueuePorts): string {
  try {
    return ports.translate(QueueText.Restarted)
  } catch {
    return unavailableRefusal(ports)
  }
}

export function stopQueue(context: QueueContext): void {
  const { ports, memory } = context
  const text = restartedText(ports)
  const waiting = memory.emptyAndTakeDeferrals()
  memory.switchTo(false)
  waiting.forEach((deferral) => { finishDeferral(deferral, text) })
  ports.log.restarted(waiting.length)
}

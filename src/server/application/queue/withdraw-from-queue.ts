import type { QueueContext } from './queue-memory'

export function withdrawFromQueue(context: QueueContext, source: number): void {
  context.memory.forgetSource(source)
}

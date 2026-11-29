import type { MessageKey } from '../../../shared'
import type { WaitingPosition } from '../../domain/queue/tick'
import type { Translate } from '../ports'

export const QueueText = {
  Position: 'queue.position',
  Full: 'queue.full',
  Restarted: 'queue.restarted',
  Replaced: 'queue.replaced',
} as const satisfies Record<string, MessageKey>

export function positionText(translate: Translate, levelName: string | null, place: WaitingPosition, extra: string): string {
  return translate(QueueText.Position, { position: place.position, total: place.total, level: levelName ?? '', waitedMs: place.waitedMs, extra })
}

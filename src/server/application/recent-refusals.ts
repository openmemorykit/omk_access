import type { RefusalView } from '../../shared/access-types'
import type { AccessContext } from './access-memory'

export function recentRefusals(context: AccessContext): readonly RefusalView[] {
  return context.memory.recentRefusals(context.ports.clock.now())
}

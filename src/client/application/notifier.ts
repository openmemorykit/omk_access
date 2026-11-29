import { ContractVersion, NotificationTone } from '@openmemorykit/ui/contract'
import type { MessageKey } from '../../shared'
import type { AccessUi, Translate } from './ports'

export interface Notifier {
  say(tone: NotificationTone, key: MessageKey): void
}

export function createNotifier(ui: Pick<AccessUi, 'notify'>, translate: Translate): Notifier {
  return { say: (tone, key) => void ui.notify({ version: ContractVersion.V1, tone, title: translate(key) }) }
}

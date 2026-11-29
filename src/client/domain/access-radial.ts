import { ContractVersion, IconName, type RadialEntry } from '@openmemorykit/ui/contract'
import { AccessRadial } from '../../shared'
import type { Translate } from './translate'

export function buildAccessRadial(translate: Translate): RadialEntry {
  return {
    version: ContractVersion.V1,
    id: AccessRadial.Main,
    label: translate('ui.radial.access'),
    description: translate('ui.radial.accessDescription'),
    icon: IconName.Shield,
    children: [
      { id: AccessRadial.Whitelist, label: translate('ui.radial.whitelist'), description: translate('ui.radial.whitelistDescription'), icon: IconName.Users },
      { id: AccessRadial.Priorities, label: translate('ui.radial.priorities'), description: translate('ui.radial.prioritiesDescription'), icon: IconName.Settings },
      { id: AccessRadial.Queue, label: translate('ui.radial.queue'), description: translate('ui.radial.queueDescription'), icon: IconName.List },
    ],
  }
}

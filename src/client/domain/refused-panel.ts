import { ContractVersion, ItemKind, PanelKind, type Item, type MenuPanel } from '@openmemorykit/ui/contract'
import { WhitelistPanel, type RefusalView } from '../../shared'
import { fitLabel, fitValue } from './display'
import { isoTime } from './moments'
import { RowPrefix, rowId } from './row-ids'
import type { Translate } from './translate'

function refusalRow(refusal: RefusalView, index: number, translate: Translate): Item {
  return {
    id: rowId(RowPrefix.Refusal, index),
    kind: ItemKind.Link,
    label: fitLabel(refusal.playerName),
    value: fitValue(refusal.identifier),
    description: translate('ui.refused.at', { time: isoTime(refusal.refusedAt) }),
  }
}

export function buildRefusedPanel(refusals: readonly RefusalView[], translate: Translate): MenuPanel {
  return {
    version: ContractVersion.V1,
    kind: PanelKind.Menu,
    id: WhitelistPanel.Refused,
    title: translate('ui.refused.title'),
    items: refusals.map((refusal, index) => refusalRow(refusal, index, translate)),
    emptyText: translate('ui.refused.empty'),
  }
}

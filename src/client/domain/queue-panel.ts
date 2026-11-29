import { ActionVariant, ContractVersion, ItemKind, PanelKind, type Item, type MenuPanel } from '@openmemorykit/ui/contract'
import { QueueItem, QueuePanel, type QueueView, type WaitingView } from '../../shared'
import { fitLabel, fitValue, sectionRow } from './display'
import { formatDuration } from './moments'
import { pageLinks } from './page-links'
import { RowPrefix, SectionId, rowId } from './row-ids'
import type { Translate } from './translate'

function waitingRow(waiting: WaitingView, index: number, translate: Translate): Item {
  return {
    id: rowId(RowPrefix.Waiting, index),
    kind: ItemKind.Info,
    label: fitLabel(waiting.playerName),
    value: fitValue(waiting.levelName ?? translate('ui.queue.levelNone')),
    description: translate('ui.queue.waited', { wait: formatDuration(waiting.waitedMs, translate) }),
  }
}

export function buildQueuePanel(view: QueueView, translate: Translate): MenuPanel {
  const links = pageLinks({ previous: QueueItem.PreviousPage, next: QueueItem.NextPage }, view, translate)
  const rows = view.waiting.map((waiting, index) => waitingRow(waiting, index, translate))
  return {
    version: ContractVersion.V1,
    kind: PanelKind.Menu,
    id: QueuePanel.List,
    title: translate('ui.queue.title'),
    subtitle: translate('ui.queue.subtitle', { waiting: view.total, occupied: view.occupied, capacity: view.capacity }),
    items: [
      { id: QueueItem.Enabled, kind: ItemKind.Toggle, label: translate('ui.queue.enabled'), value: view.enabled },
      { id: QueueItem.Refresh, kind: ItemKind.Action, label: translate('ui.queue.refresh'), variant: ActionVariant.Secondary },
      ...links.previous,
      ...rows,
      ...(rows.length === 0 ? [sectionRow(SectionId.QueueEmpty, translate('ui.queue.empty'))] : []),
      ...links.next,
    ],
  }
}

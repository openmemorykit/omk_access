import { ActionVariant, ContractVersion, IconName, ItemKind, PanelKind, type Item, type MenuPanel } from '@openmemorykit/ui/contract'
import { PriorityItem, PriorityPanel, type PriorityLevel, type PriorityPageData } from '../../shared'
import { recordRow, sectionRow } from './display'
import { pageLinks } from './page-links'
import { RowPrefix, SectionId, rowId } from './row-ids'
import type { Translate } from './translate'

function addRows(levels: readonly PriorityLevel[], translate: Translate): Item[] {
  if (levels.length === 0) return [sectionRow(SectionId.PriorityNoLevels, translate('ui.priorities.noLevels'))]
  return [{ id: PriorityItem.Add, kind: ItemKind.Action, label: translate('ui.priorities.add'), icon: IconName.Plus, variant: ActionVariant.Primary }]
}

export function buildPriorityPanel(view: PriorityPageData, levels: readonly PriorityLevel[], translate: Translate): MenuPanel {
  const links = pageLinks({ previous: PriorityItem.PreviousPage, next: PriorityItem.NextPage }, view, translate)
  const rows = view.entries.map((record, index) => recordRow(record, rowId(RowPrefix.PriorityEntry, index), record.priority ?? '', translate))
  return {
    version: ContractVersion.V1,
    kind: PanelKind.Menu,
    id: PriorityPanel.List,
    title: translate('ui.priorities.title'),
    subtitle: translate('ui.page.subtitle', { page: view.page, pageCount: view.pageCount, total: view.total }),
    items: [
      ...addRows(levels, translate),
      ...links.previous,
      ...rows,
      ...(rows.length === 0 ? [sectionRow(SectionId.PriorityEmpty, translate('ui.priorities.empty'))] : []),
      ...links.next,
    ],
  }
}

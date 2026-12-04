import { ActionVariant, ContractVersion, IconName, ItemKind, PanelKind, type MenuPanel } from '@openmemorykit/ui/contract'
import { WhitelistItem, WhitelistPanel, type ListPageData } from '../../shared'
import { identifierKind, recordRow, sectionRow } from './display'
import { pageLinks } from './page-links'
import { RowPrefix, SectionId, rowId } from './row-ids'
import type { Translate } from './translate'

export function buildListPanel(view: ListPageData, translate: Translate): MenuPanel {
  const links = pageLinks({ previous: WhitelistItem.PreviousPage, next: WhitelistItem.NextPage }, view, translate)
  const rows = view.entries.map((record, index) => recordRow(record, rowId(RowPrefix.WhitelistEntry, index), identifierKind(record.identifier), translate))
  return {
    version: ContractVersion.V1,
    kind: PanelKind.Menu,
    id: WhitelistPanel.List,
    title: translate('ui.list.title'),
    subtitle: translate('ui.page.subtitle', { page: view.page, pageCount: view.pageCount, total: view.total }),
    items: [
      { id: WhitelistItem.Enabled, kind: ItemKind.Toggle, label: translate('ui.list.enabled'), value: view.whitelistEnabled },
      { id: WhitelistItem.Add, kind: ItemKind.Action, label: translate('ui.list.add'), icon: IconName.Plus, variant: ActionVariant.Primary },
      { id: WhitelistItem.Refused, kind: ItemKind.Link, label: translate('ui.list.refused') },
      ...links.previous,
      ...rows,
      ...(rows.length === 0 ? [sectionRow(SectionId.WhitelistEmpty, translate('ui.list.empty'))] : []),
      ...links.next,
    ],
  }
}

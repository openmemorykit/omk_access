import { ActionVariant, ContractVersion, IconName, ItemKind, PanelKind, type Item, type MenuPanel } from '@openmemorykit/ui/contract'
import { PriorityItem, WhitelistItem, WhitelistPanel, type EntryView, type PriorityLevel } from '../../shared'
import { fitLabel, recordName, sectionRow } from './display'
import { isoDate } from './moments'
import { PriorityOption, levelOptions, noneOption, optionIdOf } from './priority-options'
import { SectionId } from './row-ids'
import type { Translate } from './translate'

function priorityCycle(entry: EntryView, levels: readonly PriorityLevel[], translate: Translate): Item {
  const known = entry.priority !== null && levels.some((level) => level.name === entry.priority)
  return {
    id: PriorityItem.Level,
    kind: ItemKind.Cycle,
    label: translate('ui.entry.priority'),
    options: [noneOption(translate), ...levelOptions(levels)],
    value: known && entry.priority !== null ? optionIdOf(entry.priority) : PriorityOption.None,
  }
}

function unknownLevelRows(entry: EntryView, levels: readonly PriorityLevel[], translate: Translate): Item[] {
  const unknown = entry.priority !== null && !levels.some((level) => level.name === entry.priority)
  return unknown ? [sectionRow(SectionId.PriorityUnknownLevel, translate('ui.entry.unknownLevel', { level: entry.priority ?? '' }))] : []
}

export function buildEntryPanel(entry: EntryView, levels: readonly PriorityLevel[], translate: Translate): MenuPanel {
  return {
    version: ContractVersion.V1,
    kind: PanelKind.Menu,
    id: WhitelistPanel.Entry,
    title: translate('ui.entry.title'),
    subtitle: fitLabel(recordName(entry)),
    items: [
      { id: WhitelistItem.Allowed, kind: ItemKind.Toggle, label: translate('ui.entry.allowed'), value: entry.allowed },
      priorityCycle(entry, levels, translate),
      ...unknownLevelRows(entry, levels, translate),
      sectionRow(SectionId.AddedAt, translate('ui.entry.addedAt', { date: isoDate(entry.addedAt) })),
      { id: WhitelistItem.Remove, kind: ItemKind.Action, label: translate('ui.entry.remove'), icon: IconName.Trash, variant: ActionVariant.Danger },
    ],
  }
}

import { ActionVariant, ContractVersion, IconName, ItemKind, PanelKind, type Item, type MenuPanel } from '@openmemorykit/ui/contract'
import { RecordItem, RecordPanel, type PriorityLevel, type RecordView } from '../../shared'
import { fitLabel, recordName, sectionRow } from './display'
import { isoDate } from './moments'
import { PriorityOption, levelOptions, noneOption, optionIdOf } from './priority-options'
import type { Translate } from './translate'

function priorityCycle(entry: RecordView, levels: readonly PriorityLevel[], translate: Translate): Item {
  const current = entry.priority
  const known = current !== null && levels.some((level) => level.name === current)
  return {
    id: RecordItem.Level,
    kind: ItemKind.Cycle,
    label: translate('ui.entry.priority'),
    options: [noneOption(translate), ...levelOptions(levels)],
    value: known ? optionIdOf(current) : PriorityOption.None,
  }
}

function unknownLevelRows(entry: RecordView, levels: readonly PriorityLevel[], translate: Translate): Item[] {
  const { priority } = entry
  if (priority === null || levels.some((level) => level.name === priority)) return []
  return [sectionRow(RecordItem.UnknownLevel, translate('ui.entry.unknownLevel', { level: priority }))]
}

export function buildRecordPanel(entry: RecordView, levels: readonly PriorityLevel[], translate: Translate): MenuPanel {
  return {
    version: ContractVersion.V1,
    kind: PanelKind.Menu,
    id: RecordPanel.Main,
    title: translate('ui.entry.title'),
    subtitle: fitLabel(recordName(entry)),
    items: [
      { id: RecordItem.Allowed, kind: ItemKind.Toggle, label: translate('ui.entry.allowed'), value: entry.allowed },
      priorityCycle(entry, levels, translate),
      ...unknownLevelRows(entry, levels, translate),
      sectionRow(RecordItem.AddedAt, translate('ui.entry.addedAt', { date: isoDate(entry.addedAt) })),
      { id: RecordItem.Remove, kind: ItemKind.Action, label: translate('ui.entry.remove'), icon: IconName.Trash, variant: ActionVariant.Danger },
    ],
  }
}

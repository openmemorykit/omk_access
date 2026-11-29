import { ContractVersion, ItemKind, PanelKind, type FormPanel } from '@openmemorykit/ui/contract'
import { PriorityField, PriorityPanel, type PriorityLevel } from '../../shared'
import { EMPTY_FIELD_VALUES, identifierField, labelField } from './form-fields'
import { levelOptions } from './priority-options'
import type { Translate } from './translate'

export function buildPriorityAddForm(levels: readonly PriorityLevel[], translate: Translate): FormPanel {
  const options = levelOptions(levels)
  return {
    version: ContractVersion.V1,
    kind: PanelKind.Form,
    id: PriorityPanel.Add,
    title: translate('ui.priorities.addTitle'),
    submitLabel: translate('ui.priorities.add'),
    items: [
      identifierField(PriorityField.Identifier, EMPTY_FIELD_VALUES.identifier, translate),
      labelField(PriorityField.Label, EMPTY_FIELD_VALUES.label, translate),
      { id: PriorityField.Level, kind: ItemKind.Cycle, label: translate('ui.priorities.level'), options, value: options[0]?.id ?? '' },
    ],
  }
}

import { ContractVersion, PanelKind, type FormPanel } from '@openmemorykit/ui/contract'
import { WhitelistField, WhitelistPanel } from '../../shared'
import { EMPTY_FIELD_VALUES, identifierField, labelField, type FieldValues } from './form-fields'
import type { Translate } from './translate'

export function buildAddForm(prefill: FieldValues | null, translate: Translate): FormPanel {
  const values = prefill ?? EMPTY_FIELD_VALUES
  return {
    version: ContractVersion.V1,
    kind: PanelKind.Form,
    id: WhitelistPanel.Add,
    title: translate('ui.add.title'),
    submitLabel: translate('ui.list.add'),
    items: [identifierField(WhitelistField.Identifier, values.identifier, translate), labelField(WhitelistField.Label, values.label, translate)],
  }
}

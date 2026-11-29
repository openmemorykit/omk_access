import { ItemKind, RuleKind, TextFormat, type Item } from '@openmemorykit/ui/contract'
import { ENTRY_LABEL_MAX_LENGTH, IDENTIFIER_MAX_LENGTH } from '../../shared'
import type { Translate } from './translate'

export interface FieldValues {
  readonly identifier: string
  readonly label: string
}

export const EMPTY_FIELD_VALUES: FieldValues = { identifier: '', label: '' }

export function identifierField(id: string, value: string, translate: Translate): Item {
  return {
    id,
    kind: ItemKind.Text,
    label: translate('ui.add.identifier'),
    value: value.slice(0, IDENTIFIER_MAX_LENGTH),
    maxLength: IDENTIFIER_MAX_LENGTH,
    placeholder: translate('ui.add.identifierHint'),
    rules: [{ kind: RuleKind.Required }, { kind: RuleKind.Format, format: TextFormat.PlayerIdentifier }],
  }
}

export function labelField(id: string, value: string, translate: Translate): Item {
  return { id, kind: ItemKind.Text, label: translate('ui.add.label'), value: value.slice(0, ENTRY_LABEL_MAX_LENGTH), maxLength: ENTRY_LABEL_MAX_LENGTH }
}

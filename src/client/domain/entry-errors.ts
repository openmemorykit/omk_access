import { FormOutcome, type FormResult } from '@openmemorykit/ui/contract'
import { EntryError, PriorityField, WhitelistField, type MessageKey } from '../../shared'
import type { Translate } from './translate'

export type FieldTable = Readonly<Partial<Record<EntryError, string>>>

export const EntryErrorKey: Readonly<Record<EntryError, MessageKey>> = {
  [EntryError.InvalidFormat]: 'entry.error.invalidFormat',
  [EntryError.KindNotAccepted]: 'entry.error.kindNotAccepted',
  [EntryError.Duplicate]: 'entry.error.duplicate',
  [EntryError.Full]: 'entry.error.full',
  [EntryError.LabelTooLong]: 'entry.error.labelTooLong',
  [EntryError.NotFound]: 'entry.error.notFound',
  [EntryError.Empty]: 'entry.error.empty',
  [EntryError.Unavailable]: 'entry.error.unavailable',
  [EntryError.UnknownLevel]: 'entry.error.unknownLevel',
}

export const WhitelistFormFields: FieldTable = {
  [EntryError.InvalidFormat]: WhitelistField.Identifier,
  [EntryError.KindNotAccepted]: WhitelistField.Identifier,
  [EntryError.Duplicate]: WhitelistField.Identifier,
  [EntryError.LabelTooLong]: WhitelistField.Label,
}

export const PriorityFormFields: FieldTable = {
  [EntryError.InvalidFormat]: PriorityField.Identifier,
  [EntryError.KindNotAccepted]: PriorityField.Identifier,
  [EntryError.LabelTooLong]: PriorityField.Label,
  [EntryError.UnknownLevel]: PriorityField.Level,
}

export function formRejection(error: EntryError, fields: FieldTable, translate: Translate): FormResult {
  const text = translate(EntryErrorKey[error])
  const field = fields[error]
  return field === undefined ? { outcome: FormOutcome.Rejected, message: text } : { outcome: FormOutcome.Rejected, fieldErrors: { [field]: text } }
}

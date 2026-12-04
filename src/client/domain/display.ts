import { BadgeTone, ItemKind, LABEL_MAX_LENGTH, VALUE_MAX_LENGTH, type Item } from '@openmemorykit/ui/contract'
import type { RecordView } from '../../shared'
import type { Translate } from './translate'

const KIND_SEPARATOR = ':'

export const fitLabel = (text: string): string => text.slice(0, LABEL_MAX_LENGTH)

export const fitValue = (text: string): string => text.slice(0, VALUE_MAX_LENGTH)

export const recordName = (record: RecordView): string => (record.label.length === 0 ? record.identifier : record.label)

export function identifierKind(identifier: string): string {
  const separatorIndex = identifier.indexOf(KIND_SEPARATOR)
  return separatorIndex < 0 ? identifier : identifier.slice(0, separatorIndex)
}

export function sectionRow(id: string, label: string): Item {
  return { id, kind: ItemKind.Section, label: fitLabel(label) }
}

export function recordRow(record: RecordView, id: string, value: string, translate: Translate): Item {
  const row = { id, kind: ItemKind.Link, label: fitLabel(recordName(record)), value: fitValue(value) } as const
  return record.online ? { ...row, badge: { tone: BadgeTone.Success, label: translate('ui.badge.online') } } : row
}

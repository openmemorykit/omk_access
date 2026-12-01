import { BadgeTone, ItemKind, LABEL_MAX_LENGTH, VALUE_MAX_LENGTH, type Item } from '@openmemorykit/ui/contract'
import type { RecordView } from '../../shared'
import type { Translate } from './translate'

const KIND_SEPARATOR = ':'

export const fitLabel = (text: string): string => text.slice(0, LABEL_MAX_LENGTH)

export const fitValue = (text: string): string => text.slice(0, VALUE_MAX_LENGTH)

export const recordName = (entry: RecordView): string => (entry.label.length === 0 ? entry.identifier : entry.label)

export function identifierKind(identifier: string): string {
  const separatorIndex = identifier.indexOf(KIND_SEPARATOR)
  return separatorIndex < 0 ? identifier : identifier.slice(0, separatorIndex)
}

export function sectionRow(id: string, label: string): Item {
  return { id, kind: ItemKind.Section, label: fitLabel(label) }
}

export function entryRow(entry: RecordView, id: string, value: string, translate: Translate): Item {
  const row = { id, kind: ItemKind.Link, label: fitLabel(recordName(entry)), value: fitValue(value) } as const
  return entry.online ? { ...row, badge: { tone: BadgeTone.Success, label: translate('ui.badge.online') } } : row
}

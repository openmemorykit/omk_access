import type { MessageKey } from '../../shared/message-key'
import type { Values } from './line-writer'
import type { JournalEntry, JournalReading } from './mysql/write-journal'
import { WriteKind } from './mysql/write-operation'

export type Say = (key: MessageKey, values?: Values) => void

export const PENDING_LINES_MAX = 20

const EntryWord = { Save: 'save', Delete: 'delete' } as const

type ListedLine = readonly [MessageKey, Values]

function lineOfEntry({ number, operation }: JournalEntry): ListedLine {
  switch (operation.kind) {
    case WriteKind.SaveRecord:
      return ['storage.pendingEntry', { number, kind: EntryWord.Save, identifier: operation.record.identifier }]
    case WriteKind.DeleteRecord:
      return ['storage.pendingEntry', { number, kind: EntryWord.Delete, identifier: operation.identifier }]
    case WriteKind.SaveSettings:
      return ['storage.pendingEntrySettings', { number }]
  }
}

export function holdsSettings(entries: readonly JournalEntry[]): boolean {
  return entries.some((entry) => entry.operation.kind === WriteKind.SaveSettings)
}

export function sayPendingList({ entries, unreadableKeys }: JournalReading, say: Say): void {
  const unreadableLines = unreadableKeys.map((key): ListedLine => ['storage.pendingUnreadableKey', { key }])
  const listed = [...entries.map(lineOfEntry), ...unreadableLines]
  say('storage.pendingCount', { count: listed.length })
  listed.slice(0, PENDING_LINES_MAX).forEach(([key, values]) => { say(key, values) })
  if (listed.length > PENDING_LINES_MAX) say('storage.pendingMore', { count: listed.length - PENDING_LINES_MAX })
  say(holdsSettings(entries) ? 'storage.pendingHasSettings' : 'storage.pendingNoSettings')
}

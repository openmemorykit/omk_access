import type { AccessLog, Translate } from '../application/ports'
import { createLineWriter, type Print } from './line-writer'

type PendingJournalLines = Pick<AccessLog, 'storagePendingOnEmptyTables' | 'storagePendingUnreadable'>

export function createPendingJournalLines(print: Print, translate: Translate): PendingJournalLines {
  const write = createLineWriter(print, translate)
  return {
    storagePendingOnEmptyTables(journal) {
      write('storage.pendingOnEmptyTables', { count: journal.count })
      write(journal.settingsIncluded ? 'storage.pendingReplayWhitelistKept' : 'storage.pendingReplayWhitelistOff')
      write(journal.kvpHoldsData ? 'storage.pendingDropCopyNext' : 'storage.pendingDropEmptyStart')
    },
    storagePendingUnreadable: (unreadable, readable) => { write('storage.pendingUnreadable', { unreadable, readable }) },
  }
}

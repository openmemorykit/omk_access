import type { SqlClient } from '../../application/ports'
import { statementOf } from './mysql-statements'
import type { JournalEntry, WriteJournal } from './write-journal'

export async function replayJournal(sql: SqlClient, entries: readonly JournalEntry[], journal: WriteJournal): Promise<void> {
  for (const entry of entries) {
    await sql.execute(statementOf(entry.operation))
    journal.remove(entry.key)
  }
}

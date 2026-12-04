import type { Result } from '../../../shared/result'
import type { SqlClient, StoredRecords } from '../../application/ports'
import { recordsFromRows, settingsFromRows } from './mysql-rows'
import { SELECT_ANY_RECORD, SELECT_RECORDS, SELECT_SETTINGS } from './mysql-statements'
import { CREATE_TABLE_STATEMENTS } from './mysql-tables'

export async function createTables(sql: SqlClient): Promise<void> {
  for (const statement of CREATE_TABLE_STATEMENTS) await sql.execute(statement)
}

export async function readTables(sql: SqlClient): Promise<Result<StoredRecords, Error>> {
  const records = recordsFromRows(await sql.query(SELECT_RECORDS))
  if (!records.ok) return records
  const settings = settingsFromRows(await sql.query(SELECT_SETTINGS))
  if (!settings.ok) return settings
  return { ok: true, value: { records: records.value, settings: settings.value } }
}

export function isEmpty(stored: StoredRecords): boolean {
  return stored.records.length === 0 && stored.settings === null
}

export async function tablesHoldNoRow(sql: SqlClient): Promise<boolean> {
  if ((await sql.query(SELECT_ANY_RECORD)).length > 0) return false
  return (await sql.query(SELECT_SETTINGS)).length === 0
}

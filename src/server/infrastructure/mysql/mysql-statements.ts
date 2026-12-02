import type { AccessSettings, PlayerRecord } from '../../domain/player-record'
import type { SqlStatement, SqlValue } from '../../application/ports'
import { MYSQL_SCHEMA_VERSION, MysqlTable, RecordColumn, SETTINGS_ROW_ID, SettingsColumn } from './mysql-tables'
import { WriteKind, type WriteOperation } from './write-operation'

const RECORD_COLUMNS = Object.values(RecordColumn)
const RECORD_UPDATED_COLUMNS = RECORD_COLUMNS.filter((column) => column !== RecordColumn.Identifier)
const SETTINGS_COLUMNS = Object.values(SettingsColumn)
const SETTINGS_UPDATED_COLUMNS = SETTINGS_COLUMNS.filter((column) => column !== SettingsColumn.Id)

const quoted = (column: string): string => `\`${column}\``
const columnList = (columns: readonly string[]): string => columns.map(quoted).join(', ')
const placeholders = (columns: readonly string[]): string => columns.map(() => '?').join(', ')
const assignments = (columns: readonly string[]): string => columns.map((column) => `${quoted(column)} = ?`).join(', ')

function upsertSql(table: string, columns: readonly string[], updated: readonly string[]): string {
  return `INSERT INTO ${quoted(table)} (${columnList(columns)}) VALUES (${placeholders(columns)}) ON DUPLICATE KEY UPDATE ${assignments(updated)}`
}

export const RecordSql = {
  SelectAll: `SELECT ${columnList(RECORD_COLUMNS)} FROM ${quoted(MysqlTable.Records)}`,
  SelectAny: `SELECT ${quoted(RecordColumn.Identifier)} FROM ${quoted(MysqlTable.Records)} LIMIT 1`,
  Upsert: upsertSql(MysqlTable.Records, RECORD_COLUMNS, RECORD_UPDATED_COLUMNS),
  Delete: `DELETE FROM ${quoted(MysqlTable.Records)} WHERE ${quoted(RecordColumn.Identifier)} = ?`,
} as const

export const SettingsSql = {
  Select: `SELECT ${columnList(SETTINGS_UPDATED_COLUMNS)} FROM ${quoted(MysqlTable.Settings)} WHERE ${quoted(SettingsColumn.Id)} = ?`,
  Upsert: upsertSql(MysqlTable.Settings, SETTINGS_COLUMNS, SETTINGS_UPDATED_COLUMNS),
} as const

export const SELECT_RECORDS: SqlStatement = { sql: RecordSql.SelectAll, parameters: [] }
export const SELECT_ANY_RECORD: SqlStatement = { sql: RecordSql.SelectAny, parameters: [] }
export const SELECT_SETTINGS: SqlStatement = { sql: SettingsSql.Select, parameters: [SETTINGS_ROW_ID] }

export function upsertRecordStatement(record: PlayerRecord): SqlStatement {
  const updated: readonly SqlValue[] = [record.label, record.allowed, record.priority, record.addedBy, record.addedAt]
  return { sql: RecordSql.Upsert, parameters: [record.identifier, ...updated, ...updated] }
}

export function deleteRecordStatement(identifier: string): SqlStatement {
  return { sql: RecordSql.Delete, parameters: [identifier] }
}

export function upsertSettingsStatement(settings: AccessSettings): SqlStatement {
  const updated: readonly SqlValue[] = [MYSQL_SCHEMA_VERSION, settings.whitelistEnabled, settings.queueEnabled]
  return { sql: SettingsSql.Upsert, parameters: [SETTINGS_ROW_ID, ...updated, ...updated] }
}

export function statementOf(operation: WriteOperation): SqlStatement {
  switch (operation.kind) {
    case WriteKind.SaveRecord:
      return upsertRecordStatement(operation.record)
    case WriteKind.DeleteRecord:
      return deleteRecordStatement(operation.identifier)
    case WriteKind.SaveSettings:
      return upsertSettingsStatement(operation.settings)
  }
}

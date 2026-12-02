import { ADDED_BY_MAX_LENGTH, ENTRY_LABEL_MAX_LENGTH, IDENTIFIER_MAX_LENGTH, PRIORITY_NAME_MAX_LENGTH } from '../../../shared/limits'
import type { SqlStatement } from '../../application/ports'

export const MysqlTable = { Records: 'omk_access_records', Settings: 'omk_access_settings' } as const

export const RecordColumn = {
  Identifier: 'identifier',
  Label: 'label',
  Allowed: 'allowed',
  Priority: 'priority',
  AddedBy: 'added_by',
  AddedAt: 'added_at',
} as const

export const SettingsColumn = {
  Id: 'id',
  SchemaVersion: 'schema_version',
  WhitelistEnabled: 'whitelist_enabled',
  QueueEnabled: 'queue_enabled',
} as const

export const MYSQL_SCHEMA_VERSION = '1'
export const SCHEMA_VERSION_MAX_LENGTH = 8
export const SETTINGS_ROW_ID = 1

export const ColumnLength = {
  Identifier: IDENTIFIER_MAX_LENGTH,
  Label: ENTRY_LABEL_MAX_LENGTH,
  Priority: PRIORITY_NAME_MAX_LENGTH,
  AddedBy: ADDED_BY_MAX_LENGTH,
} as const

const TABLE_OPTIONS = 'ENGINE = InnoDB DEFAULT CHARSET = utf8mb4'
const NO_PARAMETERS: SqlStatement['parameters'] = []

const RECORDS_COLUMNS = [
  `\`${RecordColumn.Identifier}\` VARCHAR(${ColumnLength.Identifier}) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY`,
  `\`${RecordColumn.Label}\` VARCHAR(${ColumnLength.Label}) NOT NULL`,
  `\`${RecordColumn.Allowed}\` TINYINT(1) NOT NULL`,
  `\`${RecordColumn.Priority}\` VARCHAR(${ColumnLength.Priority}) NULL`,
  `\`${RecordColumn.AddedBy}\` VARCHAR(${ColumnLength.AddedBy}) NOT NULL`,
  `\`${RecordColumn.AddedAt}\` BIGINT NOT NULL`,
]

const SETTINGS_COLUMNS = [
  `\`${SettingsColumn.Id}\` TINYINT NOT NULL PRIMARY KEY`,
  `\`${SettingsColumn.SchemaVersion}\` VARCHAR(${SCHEMA_VERSION_MAX_LENGTH}) NOT NULL`,
  `\`${SettingsColumn.WhitelistEnabled}\` TINYINT(1) NOT NULL`,
  `\`${SettingsColumn.QueueEnabled}\` TINYINT(1) NOT NULL`,
]

function createTable(table: string, columns: readonly string[]): SqlStatement {
  return { sql: `CREATE TABLE IF NOT EXISTS \`${table}\` (${columns.join(', ')}) ${TABLE_OPTIONS}`, parameters: NO_PARAMETERS }
}

export const CREATE_TABLE_STATEMENTS: readonly SqlStatement[] = [
  createTable(MysqlTable.Records, RECORDS_COLUMNS),
  createTable(MysqlTable.Settings, SETTINGS_COLUMNS),
]

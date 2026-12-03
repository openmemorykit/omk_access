import { describe, expect, it } from 'vitest'
import type { SqlStatement } from '../../../../src/server/application/ports'
import { deleteRecordStatement, statementOf, upsertRecordStatement, upsertSettingsStatement } from '../../../../src/server/infrastructure/mysql/mysql-statements'
import { CREATE_TABLE_STATEMENTS, MYSQL_SCHEMA_VERSION } from '../../../../src/server/infrastructure/mysql/mysql-tables'
import { WriteKind } from '../../../../src/server/infrastructure/mysql/write-operation'
import { ADDED_BY_MAX_LENGTH, ENTRY_LABEL_MAX_LENGTH, IDENTIFIER_MAX_LENGTH, PRIORITY_NAME_MAX_LENGTH } from '../../../../src/shared/limits'
import { LICENSE_IDENTIFIER, START, recordOf } from '../../../support/fake-ports'

const placeholders = (statement: SqlStatement): number => statement.sql.split('?').length - 1

describe('table creation', () => {
  it('creates both tables only if they are absent, with lengths taken from the limits', () => {
    const [records, settings] = CREATE_TABLE_STATEMENTS.map((statement) => statement.sql)
    expect(CREATE_TABLE_STATEMENTS.every((statement) => statement.parameters.length === 0)).toBe(true)
    expect(records).toContain('CREATE TABLE IF NOT EXISTS `omk_access_records`')
    expect(records).toContain(`\`identifier\` VARCHAR(${IDENTIFIER_MAX_LENGTH}) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY`)
    expect(records).toContain(`\`label\` VARCHAR(${ENTRY_LABEL_MAX_LENGTH}) NOT NULL`)
    expect(records).toContain('`allowed` TINYINT(1) NOT NULL')
    expect(records).toContain(`\`priority\` VARCHAR(${PRIORITY_NAME_MAX_LENGTH}) NULL`)
    expect(records).toContain(`\`added_by\` VARCHAR(${ADDED_BY_MAX_LENGTH}) NOT NULL`)
    expect(records).toContain('`added_at` BIGINT NOT NULL')
    expect(settings).toContain('CREATE TABLE IF NOT EXISTS `omk_access_settings`')
    expect(settings).toContain('`id` TINYINT NOT NULL PRIMARY KEY')
    expect(settings).toContain('`schema_version` VARCHAR(8) NOT NULL')
    expect(settings).toContain('`whitelist_enabled` TINYINT(1) NOT NULL')
    expect(settings).toContain('`queue_enabled` TINYINT(1) NOT NULL')
  })
})

describe('write statements', () => {
  const record = recordOf(LICENSE_IDENTIFIER, { label: "O'Brien; DROP TABLE x", priority: 'vip' })

  it('saves a record with INSERT … ON DUPLICATE KEY UPDATE and every value as a parameter', () => {
    const statement = upsertRecordStatement(record)
    expect(statement.sql).toMatch(/^INSERT INTO `omk_access_records` \(.+\) VALUES \(\?, \?, \?, \?, \?, \?\) ON DUPLICATE KEY UPDATE /)
    expect(statement.parameters).toEqual([LICENSE_IDENTIFIER, record.label, true, 'vip', 'console', START, record.label, true, 'vip', 'console', START])
    expect(placeholders(statement)).toBe(statement.parameters.length)
    expect(statement.sql).not.toContain('Brien')
  })

  it('deletes a record by its identifier as a parameter', () => {
    expect(deleteRecordStatement(LICENSE_IDENTIFIER)).toEqual({ sql: 'DELETE FROM `omk_access_records` WHERE `identifier` = ?', parameters: [LICENSE_IDENTIFIER] })
  })

  it('saves the settings in the single row, with the schema version', () => {
    const statement = upsertSettingsStatement({ whitelistEnabled: true, queueEnabled: false })
    expect(statement.sql).toMatch(/^INSERT INTO `omk_access_settings` .+ ON DUPLICATE KEY UPDATE /)
    expect(statement.parameters).toEqual([1, MYSQL_SCHEMA_VERSION, true, false, MYSQL_SCHEMA_VERSION, true, false])
    expect(placeholders(statement)).toBe(statement.parameters.length)
  })

  it('turns each write operation into its statement', () => {
    expect(statementOf({ kind: WriteKind.SaveRecord, record })).toEqual(upsertRecordStatement(record))
    expect(statementOf({ kind: WriteKind.DeleteRecord, identifier: LICENSE_IDENTIFIER })).toEqual(deleteRecordStatement(LICENSE_IDENTIFIER))
    const settings = { whitelistEnabled: false, queueEnabled: true }
    expect(statementOf({ kind: WriteKind.SaveSettings, settings })).toEqual(upsertSettingsStatement(settings))
  })
})

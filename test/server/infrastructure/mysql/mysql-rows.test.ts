import { describe, expect, it } from 'vitest'
import { recordFitsColumns, recordsFromRows, settingsFromRows } from '../../../../src/server/infrastructure/mysql/mysql-rows'
import { MYSQL_SCHEMA_VERSION } from '../../../../src/server/infrastructure/mysql/mysql-tables'
import { LICENSE_IDENTIFIER, START, recordOf } from '../../../support/fake-ports'

const ROW = { identifier: LICENSE_IDENTIFIER, label: 'Alex', allowed: true, priority: 'vip', added_by: 'console', added_at: START }
const SETTINGS_ROW = { schema_version: MYSQL_SCHEMA_VERSION, whitelist_enabled: true, queue_enabled: false }

describe('records read from omk_access_records', () => {
  it('turns a valid row, in the shape oxmysql gives, into a record', () => {
    expect(recordsFromRows([ROW, { ...ROW, identifier: 'discord:123456789012345678', priority: null, allowed: false }])).toEqual({
      ok: true,
      value: [
        recordOf(LICENSE_IDENTIFIER, { priority: 'vip' }),
        recordOf('discord:123456789012345678', { priority: null, allowed: false }),
      ],
    })
  })

  it('accepts a label of 32 characters counted as MySQL counts them, emoji included', () => {
    expect(recordsFromRows([{ ...ROW, label: '😀'.repeat(32) }]).ok).toBe(true)
  })

  it.each([
    ['a label of 33 characters', { label: 'a'.repeat(33) }],
    ['an empty identifier', { identifier: '' }],
    ['an identifier of 82 characters', { identifier: `license:${'a'.repeat(74)}` }],
    ['an identifier out of ASCII', { identifier: 'license:é' }],
    ['allowed read as a number, a type the adapter never gives', { allowed: 1 }],
    ['allowed read as a string', { allowed: '1' }],
    ['a level of 17 characters', { priority: 'a'.repeat(17) }],
    ['an author of 25 characters', { added_by: 'a'.repeat(25) }],
    ['added_at read as a string, as oxmysql gives an unsafe BIGINT', { added_at: '9007199254740993' }],
    ['a negative added_at', { added_at: -1 }],
    ['a missing column', { label: undefined }],
    ['an unknown column', { extra: 1 }],
  ])('refuses %s', (_case, change) => {
    const outcome = recordsFromRows([ROW, Object.fromEntries(Object.entries({ ...ROW, ...change }).filter(([, value]) => value !== undefined))])
    expect(outcome.ok).toBe(false)
    expect(outcome.ok ? '' : outcome.error.message).toBe('Unreadable row in omk_access_records')
  })
})

describe('settings read from omk_access_settings', () => {
  it('reads no settings from an empty table', () => {
    expect(settingsFromRows([])).toEqual({ ok: true, value: null })
  })

  it('reads the switches of the single row', () => {
    expect(settingsFromRows([SETTINGS_ROW])).toEqual({ ok: true, value: { whitelistEnabled: true, queueEnabled: false } })
  })

  it('refuses a schema version it does not know', () => {
    const outcome = settingsFromRows([{ ...SETTINGS_ROW, schema_version: '2' }])
    expect(outcome.ok ? '' : outcome.error.message).toBe('Unknown schema version in omk_access_settings')
  })

  it.each([
    ['a switch read as a number', { whitelist_enabled: 0 }],
    ['a missing switch', { queue_enabled: undefined }],
  ])('refuses %s', (_case, change) => {
    const row = Object.fromEntries(Object.entries({ ...SETTINGS_ROW, ...change }).filter(([, value]) => value !== undefined))
    const outcome = settingsFromRows([row])
    expect(outcome.ok ? '' : outcome.error.message).toBe('Unreadable row in omk_access_settings')
  })
})

describe('a record from the KVP before the copy', () => {
  it('fits the columns when every field is within its bound', () => {
    expect(recordFitsColumns(recordOf(LICENSE_IDENTIFIER, { label: 'a'.repeat(32), addedBy: 'b'.repeat(24), priority: 'c'.repeat(16) }))).toBe(true)
  })

  it.each([
    ['a label too long', { label: 'a'.repeat(33) }],
    ['an author too long', { addedBy: 'b'.repeat(25) }],
    ['a level too long', { priority: 'c'.repeat(17) }],
    ['a date that is not a whole number', { addedAt: 1.5 }],
  ])('does not fit with %s', (_case, change) => {
    expect(recordFitsColumns(recordOf(LICENSE_IDENTIFIER, change))).toBe(false)
  })
})

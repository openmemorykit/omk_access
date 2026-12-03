import * as v from 'valibot'
import type { Result } from '../../../shared/result'
import type { AccessSettings, PlayerRecord } from '../../domain/player-record'
import { ColumnLength, MYSQL_SCHEMA_VERSION, MysqlTable } from './mysql-tables'

const PRINTABLE_ASCII = /^[\x21-\x7E]+$/

function fitsColumn(maxLength: number): v.CheckAction<string, undefined> {
  return v.check((text: string) => [...text].length <= maxLength)
}

const IdentifierSchema = v.pipe(v.string(), v.regex(PRINTABLE_ASCII), fitsColumn(ColumnLength.Identifier))
const LabelSchema = v.pipe(v.string(), fitsColumn(ColumnLength.Label))
const PrioritySchema = v.nullable(v.pipe(v.string(), fitsColumn(ColumnLength.Priority)))
const AddedBySchema = v.pipe(v.string(), fitsColumn(ColumnLength.AddedBy))
const AddedAtSchema = v.pipe(v.number(), v.safeInteger(), v.minValue(0))

export const PlayerRecordSchema = v.strictObject({
  identifier: IdentifierSchema,
  label: LabelSchema,
  allowed: v.boolean(),
  priority: PrioritySchema,
  addedBy: AddedBySchema,
  addedAt: AddedAtSchema,
})

export const AccessSettingsSchema = v.strictObject({ whitelistEnabled: v.boolean(), queueEnabled: v.boolean() })

const RecordRowSchema = v.pipe(
  v.strictObject({
    identifier: IdentifierSchema,
    label: LabelSchema,
    allowed: v.boolean(),
    priority: PrioritySchema,
    added_by: AddedBySchema,
    added_at: AddedAtSchema,
  }),
  v.transform((row): PlayerRecord => ({
    identifier: row.identifier,
    label: row.label,
    allowed: row.allowed,
    priority: row.priority,
    addedBy: row.added_by,
    addedAt: row.added_at,
  })),
)

const SettingsRowSchema = v.strictObject({ schema_version: v.string(), whitelist_enabled: v.boolean(), queue_enabled: v.boolean() })

function unreadableRow(table: string): Error {
  return new Error(`Unreadable row in ${table}`)
}

export function recordFitsColumns(record: PlayerRecord): boolean {
  return v.is(PlayerRecordSchema, record)
}

export function recordsFromRows(rows: readonly unknown[]): Result<PlayerRecord[], Error> {
  const parsed = v.safeParse(v.array(RecordRowSchema), rows)
  return parsed.success ? { ok: true, value: parsed.output } : { ok: false, error: unreadableRow(MysqlTable.Records) }
}

export function settingsFromRows(rows: readonly unknown[]): Result<AccessSettings | null, Error> {
  const [row] = rows
  if (row === undefined) return { ok: true, value: null }
  const parsed = v.safeParse(SettingsRowSchema, row)
  if (!parsed.success) return { ok: false, error: unreadableRow(MysqlTable.Settings) }
  if (parsed.output.schema_version !== MYSQL_SCHEMA_VERSION) return { ok: false, error: new Error(`Unknown schema version in ${MysqlTable.Settings}`) }
  return { ok: true, value: { whitelistEnabled: parsed.output.whitelist_enabled, queueEnabled: parsed.output.queue_enabled } }
}

import type { ValueOf } from '@openmemorykit/core/shared'
import type { FrameworkBridge, SqlClient, SqlStatement, Timer } from '../application/ports'
import { isGroupName } from '../domain/group-names'

export const EsxIdentifierForm = { License: 'license', Char: 'char' } as const
export type EsxIdentifierForm = ValueOf<typeof EsxIdentifierForm>

export const ESX_RESOURCE = 'es_extended'
export const FRAMEWORK_LOOKUP_TIMEOUT_MS = 2000
export const FRAMEWORK_LOOKUP_TIMEOUT_TEXT = `no answer from the database within ${FRAMEWORK_LOOKUP_TIMEOUT_MS} ms`

export interface EsxSettings {
  identifierForm(): EsxIdentifierForm
  characterSlots(): number
  strongestGroup(groups: readonly string[]): string | null
}

export interface FrameworkLookupLog {
  lookupFailed(error: unknown): void
  groupReadFailed(error: unknown): void
}

export interface EsxBridgeParts {
  readonly sql: SqlClient
  readonly timer: Timer
  readonly settings: EsxSettings
  readonly log: FrameworkLookupLog
}

interface EsxExports {
  RunStaticPlayerMethod(source: number, method: string): unknown
}

type Lookup = { readonly answered: true, readonly rows: readonly Record<string, unknown>[] } | { readonly answered: false, readonly error: unknown }

const GET_GROUP_METHOD = 'getGroup'
const LICENSE_PREFIX = 'license:'
const CHARACTER_PREFIX = 'char'
const PLACEHOLDER = '?'
const PLACEHOLDER_SEPARATOR = ', '
const USERS_TABLE = 'users'
const IDENTIFIER_COLUMN = 'identifier'
const GROUP_COLUMN = 'group'
const SELECT_GROUP = `SELECT \`${GROUP_COLUMN}\` FROM \`${USERS_TABLE}\` WHERE \`${IDENTIFIER_COLUMN}\``

function esxExports(): EsxExports {
  return globalThis.exports[ESX_RESOURCE] as unknown as EsxExports
}

function groupOf(log: FrameworkLookupLog, source: number): string | null {
  try {
    const group = esxExports().RunStaticPlayerMethod(source, GET_GROUP_METHOD)
    return isGroupName(group) ? group : null
  } catch (error) {
    log.groupReadFailed(error)
    return null
  }
}

function licenceOf(identifiers: readonly string[]): string | null {
  const licence = identifiers.find((identifier) => identifier.startsWith(LICENSE_PREFIX))?.slice(LICENSE_PREFIX.length) ?? ''
  return licence.length > 0 ? licence : null
}

function statementFor(licence: string, settings: EsxSettings): SqlStatement {
  if (settings.identifierForm() === EsxIdentifierForm.License) return { sql: `${SELECT_GROUP} = ${PLACEHOLDER}`, parameters: [licence] }
  const parameters = Array.from({ length: settings.characterSlots() }, (_, index) => `${CHARACTER_PREFIX}${index + 1}:${licence}`)
  const placeholders = parameters.map(() => PLACEHOLDER).join(PLACEHOLDER_SEPARATOR)
  return { sql: `${SELECT_GROUP} IN (${placeholders})`, parameters }
}

function queryWithinLookupTime(parts: EsxBridgeParts, statement: SqlStatement): Promise<Lookup> {
  return new Promise((resolve) => {
    const cancelDelay = parts.timer.after(FRAMEWORK_LOOKUP_TIMEOUT_MS, () => { resolve({ answered: false, error: FRAMEWORK_LOOKUP_TIMEOUT_TEXT }) })
    const settle = (lookup: Lookup): void => {
      cancelDelay()
      resolve(lookup)
    }
    try {
      parts.sql.query(statement).then((rows) => { settle({ answered: true, rows }) }, (error: unknown) => { settle({ answered: false, error }) })
    } catch (error) {
      settle({ answered: false, error })
    }
  })
}

async function groupOfConnecting(parts: EsxBridgeParts, identifiers: readonly string[]): Promise<string | null> {
  const licence = licenceOf(identifiers)
  if (licence === null) return null
  const lookup = await queryWithinLookupTime(parts, statementFor(licence, parts.settings))
  if (!lookup.answered) {
    parts.log.lookupFailed(lookup.error)
    return null
  }
  const groups = lookup.rows.map((row) => row[GROUP_COLUMN]).filter(isGroupName)
  return parts.settings.strongestGroup(groups)
}

export function createEsxBridge(parts: EsxBridgeParts): FrameworkBridge {
  return {
    groupOf: (source) => groupOf(parts.log, source),
    groupOfConnecting: (identifiers) => groupOfConnecting(parts, identifiers),
  }
}

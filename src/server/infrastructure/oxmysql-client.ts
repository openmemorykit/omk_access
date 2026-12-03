import { SqlCallTimeout, type SqlClient, type SqlLateOutcome, type SqlStatement, type SqlValue, type Timer } from '../application/ports'
import type { Result } from '../../shared/result'
import { errorText } from './error-text'

export const OXMYSQL_RESOURCE = 'oxmysql'
export const MYSQL_CALL_TIMEOUT_MS = 10_000

export const OxmysqlFailure = {
  NotStarted: 'oxmysql is not started',
  UnexpectedResult: 'oxmysql answered a result of an unexpected shape',
} as const

const ResourceState = { Started: 'started' } as const
const ERROR_IN_CALLBACK = true
const NO_SHARED_PARAMETERS: readonly SqlValue[] = []

type OxmysqlCallback = (result: unknown, error?: unknown) => void

interface OxmysqlTransactionQuery {
  readonly query: string
  readonly parameters: readonly SqlValue[]
}

interface OxmysqlExports {
  query(sql: string, parameters: readonly SqlValue[], callback: OxmysqlCallback, invokingResource: string, errorInCallback: boolean): void
  update(sql: string, parameters: readonly SqlValue[], callback: OxmysqlCallback, invokingResource: string, errorInCallback: boolean): void
  transaction(queries: readonly OxmysqlTransactionQuery[], parameters: readonly SqlValue[], callback: OxmysqlCallback, invokingResource: string, errorInCallback: boolean): void
}

type Invocation = (oxmysql: OxmysqlExports, callback: OxmysqlCallback) => void

interface CallSettlers<Value> {
  readonly resolve: (value: Value) => void
  readonly reject: (error: unknown) => void
}

function oxmysqlExports(): OxmysqlExports {
  return globalThis.exports[OXMYSQL_RESOURCE] as unknown as OxmysqlExports
}

function isStarted(): boolean {
  return GetResourceState(OXMYSQL_RESOURCE) === ResourceState.Started
}

function isRowList(result: unknown): result is readonly Record<string, unknown>[] {
  return Array.isArray(result) && result.every((row: unknown) => typeof row === 'object' && row !== null && !Array.isArray(row))
}

function isNumber(result: unknown): result is number {
  return typeof result === 'number'
}

function isBoolean(result: unknown): result is boolean {
  return typeof result === 'boolean'
}

function answerOutcome<Value>(result: unknown, error: unknown, accepts: (result: unknown) => result is Value): Result<Value, Error> {
  if (error !== undefined && error !== null) return { ok: false, error: new Error(errorText(error)) }
  if (!accepts(result)) return { ok: false, error: new Error(OxmysqlFailure.UnexpectedResult) }
  return { ok: true, value: result }
}

function settle<Value>(outcome: Result<Value, Error>, { resolve, reject }: CallSettlers<Value>): void {
  if (outcome.ok) resolve(outcome.value)
  else reject(outcome.error)
}

function startCall<Value>(timer: Timer, invoke: Invocation, accepts: (result: unknown) => result is Value, settlers: CallSettlers<Value>): void {
  let answered = false
  let reportLate: ((outcome: SqlLateOutcome) => void) | null = null
  const cancelTimeout = timer.after(MYSQL_CALL_TIMEOUT_MS, () => {
    settlers.reject(new SqlCallTimeout(new Promise<SqlLateOutcome>((resolve) => { reportLate = resolve })))
  })
  const onAnswer: OxmysqlCallback = (result, error) => {
    if (answered) return
    answered = true
    cancelTimeout()
    const outcome = answerOutcome(result, error, accepts)
    if (reportLate === null) settle(outcome, settlers)
    else reportLate(outcome)
  }
  try {
    invoke(oxmysqlExports(), onAnswer)
  } catch (error) {
    cancelTimeout()
    settlers.reject(error)
  }
}

function callOxmysql<Value>(timer: Timer, invoke: Invocation, accepts: (result: unknown) => result is Value): Promise<Value> {
  return new Promise<Value>((resolve, reject) => {
    if (!isStarted()) {
      reject(new Error(OxmysqlFailure.NotStarted))
      return
    }
    startCall(timer, invoke, accepts, { resolve, reject })
  })
}

function transactionQueries(statements: readonly SqlStatement[]): readonly OxmysqlTransactionQuery[] {
  return statements.map(({ sql, parameters }) => ({ query: sql, parameters }))
}

export function createOxmysqlClient(timer: Timer): SqlClient {
  const resource = (): string => GetCurrentResourceName()
  return {
    ready: isStarted,
    query: ({ sql, parameters }) => callOxmysql(timer, (oxmysql, callback) => oxmysql.query(sql, parameters, callback, resource(), ERROR_IN_CALLBACK), isRowList),
    execute: ({ sql, parameters }) => callOxmysql(timer, (oxmysql, callback) => oxmysql.update(sql, parameters, callback, resource(), ERROR_IN_CALLBACK), isNumber),
    transaction: (statements) => callOxmysql(timer, (oxmysql, callback) => oxmysql.transaction(transactionQueries(statements), NO_SHARED_PARAMETERS, callback, resource(), ERROR_IN_CALLBACK), isBoolean),
  }
}

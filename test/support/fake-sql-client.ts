import { SqlCallTimeout, type SqlClient, type SqlLateOutcome, type SqlStatement } from '../../src/server/application/ports'
import { RecordSql, SettingsSql } from '../../src/server/infrastructure/mysql/mysql-statements'
import { CREATE_TABLE_STATEMENTS, MysqlTable } from '../../src/server/infrastructure/mysql/mysql-tables'

export const FAKE_SQL_NOT_STARTED = 'the fake database is not started'

export const SqlMethod = { Query: 'query', Execute: 'execute', Transaction: 'transaction' } as const
type SqlMethod = (typeof SqlMethod)[keyof typeof SqlMethod]

export const TransactionAnswer = { Commit: 'commit', Refuse: 'refuse', TimeOut: 'timeOut', Fail: 'fail' } as const
type TransactionAnswer = (typeof TransactionAnswer)[keyof typeof TransactionAnswer]

export interface FakeSqlCall {
  readonly method: SqlMethod
  readonly statements: readonly SqlStatement[]
}

export type FakeRow = Record<string, unknown>

export interface FakeDatabase {
  readonly tables: Set<string>
  readonly records: Map<string, FakeRow>
  settings: FakeRow | null
}

export interface LateCall {
  succeedLate(): void
  failLate(message: string): void
}

export interface HeldCall {
  readonly statement: SqlStatement
  succeed(): void
  fail(message: string): void
  timeOut(): LateCall
}

export interface FakeSqlClient extends SqlClient {
  readonly calls: FakeSqlCall[]
  readonly database: FakeDatabase
  readonly held: HeldCall[]
  readonly executeFailures: string[]
  started: boolean
  holdExecutes: boolean
  transactionAnswer: TransactionAnswer
  queryFailure: string | null
  statements(): readonly SqlStatement[]
  sqlOf(method: SqlMethod): readonly string[]
}

const CREATE_SQL = new Set(CREATE_TABLE_STATEMENTS.map((statement) => statement.sql))
const RECORD_FIELDS = ['identifier', 'label', 'allowed', 'priority', 'added_by', 'added_at']

function apply(database: FakeDatabase, { sql, parameters }: SqlStatement): void {
  if (CREATE_SQL.has(sql)) {
    database.tables.add(sql.includes(MysqlTable.Records) ? MysqlTable.Records : MysqlTable.Settings)
  } else if (sql === RecordSql.Upsert) {
    database.records.set(String(parameters[0]), Object.fromEntries(RECORD_FIELDS.map((field, index) => [field, parameters[index]])))
  } else if (sql === RecordSql.Delete) {
    database.records.delete(String(parameters[0]))
  } else if (sql === SettingsSql.Upsert) {
    Object.assign(database, { settings: { schema_version: parameters[1], whitelist_enabled: parameters[2], queue_enabled: parameters[3] } })
  } else {
    throw new Error(`the fake database does not know ${sql}`)
  }
}

function rowsOf(database: FakeDatabase, { sql }: SqlStatement): readonly FakeRow[] {
  if (sql === RecordSql.SelectAll) return [...database.records.values()].map((row) => ({ ...row }))
  if (sql === RecordSql.SelectAny) return [...database.records.keys()].slice(0, 1).map((identifier) => ({ identifier }))
  if (sql === SettingsSql.Select) return database.settings === null ? [] : [{ ...database.settings }]
  throw new Error(`the fake database cannot read ${sql}`)
}

function timedOutCall(database: FakeDatabase, statement: SqlStatement, reject: (error: unknown) => void): LateCall {
  let report: (late: SqlLateOutcome) => void = () => undefined
  reject(new SqlCallTimeout(new Promise<SqlLateOutcome>((resolveLate) => { report = resolveLate })))
  return {
    succeedLate: () => { apply(database, statement); report({ ok: true, value: 1 }) },
    failLate: (message) => { report({ ok: false, error: new Error(message) }) },
  }
}

function holdCall(fake: FakeSqlClient, statement: SqlStatement): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    fake.held.push({
      statement,
      succeed: () => { apply(fake.database, statement); resolve(1) },
      fail: (message) => { reject(new Error(message)) },
      timeOut: () => timedOutCall(fake.database, statement, reject),
    })
  })
}

function runTransaction(fake: FakeSqlClient, statements: readonly SqlStatement[]): Promise<boolean> {
  if (fake.transactionAnswer === TransactionAnswer.TimeOut) return Promise.reject(new SqlCallTimeout(new Promise<SqlLateOutcome>(() => undefined)))
  if (fake.transactionAnswer === TransactionAnswer.Refuse) return Promise.resolve(false)
  if (fake.transactionAnswer === TransactionAnswer.Fail) return Promise.reject(new Error('Connection lost'))
  statements.forEach((statement) => { apply(fake.database, statement) })
  return Promise.resolve(true)
}

function runExecute(fake: FakeSqlClient, statement: SqlStatement): Promise<number> {
  const failure = fake.executeFailures.shift()
  if (failure !== undefined) return Promise.reject(new Error(failure))
  if (fake.holdExecutes) return holdCall(fake, statement)
  apply(fake.database, statement)
  return Promise.resolve(1)
}

export function createFakeSqlClient(): FakeSqlClient {
  const fake: FakeSqlClient = {
    calls: [],
    database: { tables: new Set(), records: new Map(), settings: null },
    held: [],
    executeFailures: [],
    started: false,
    holdExecutes: false,
    transactionAnswer: TransactionAnswer.Commit,
    queryFailure: null,
    statements: () => fake.calls.flatMap((call) => call.statements),
    sqlOf: (method) => fake.calls.filter((call) => call.method === method).flatMap((call) => call.statements.map((statement) => statement.sql)),
    ready: () => fake.started,
    query(statement) {
      fake.calls.push({ method: SqlMethod.Query, statements: [statement] })
      if (!fake.started) return Promise.reject(new Error(FAKE_SQL_NOT_STARTED))
      if (fake.queryFailure !== null) return Promise.reject(new Error(fake.queryFailure))
      return Promise.resolve(rowsOf(fake.database, statement))
    },
    execute(statement) {
      fake.calls.push({ method: SqlMethod.Execute, statements: [statement] })
      if (!fake.started) return Promise.reject(new Error(FAKE_SQL_NOT_STARTED))
      return runExecute(fake, statement)
    },
    transaction(statements) {
      fake.calls.push({ method: SqlMethod.Transaction, statements })
      if (!fake.started) return Promise.reject(new Error(FAKE_SQL_NOT_STARTED))
      return runTransaction(fake, statements)
    },
  }
  return fake
}

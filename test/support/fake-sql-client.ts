import type { SqlClient, SqlStatement } from '../../src/server/application/ports'

export const FAKE_SQL_NOT_STARTED = 'the fake database is not started'

export interface FakeSqlClient extends SqlClient {
  readonly statements: SqlStatement[]
  started: boolean
}

export function createFakeSqlClient(): FakeSqlClient {
  const statements: SqlStatement[] = []
  const refuse = (...called: readonly SqlStatement[]): Promise<never> => {
    statements.push(...called)
    return Promise.reject(new Error(FAKE_SQL_NOT_STARTED))
  }
  const fake: FakeSqlClient = {
    statements,
    started: false,
    ready: () => fake.started,
    query: (statement) => refuse(statement),
    execute: (statement) => refuse(statement),
    transaction: (called) => refuse(...called),
  }
  return fake
}

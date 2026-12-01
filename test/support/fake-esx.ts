import { vi } from 'vitest'
import type { SqlClient, SqlStatement } from '../../src/server/application/ports'

export const ESX_LICENCE = '0123456789abcdef0123456789abcdef01234567'
export const ESX_LICENSE_IDENTIFIER = `license:${ESX_LICENCE}`

export type GroupRows = readonly Record<string, unknown>[]
export const NEVER = 'never'

export type GroupAnswer = GroupRows | Error | typeof NEVER

export interface FakeGroupDatabase {
  readonly statements: SqlStatement[]
  answer: GroupAnswer
  readonly query: SqlClient['query']
  answerLate(rows: GroupRows): void
}

export function createGroupDatabase(): FakeGroupDatabase {
  const statements: SqlStatement[] = []
  const late: ((rows: GroupRows) => void)[] = []
  const database: FakeGroupDatabase = {
    statements,
    answer: [],
    query(statement) {
      statements.push(statement)
      const answer = database.answer
      if (answer === NEVER) return new Promise<GroupRows>((resolve) => { late.push(resolve) })
      if (answer instanceof Error) return Promise.reject(answer)
      return Promise.resolve(answer)
    },
    answerLate: (rows) => { late.forEach((resolve) => { resolve(rows) }) },
  }
  return database
}

export function sqlClientOf(database: FakeGroupDatabase): SqlClient {
  const refuse = (): Promise<never> => Promise.reject(new Error('only SELECT is expected from the framework bridge'))
  return { ready: () => true, query: (statement) => database.query(statement), execute: refuse, transaction: refuse }
}

export interface FakeEsx {
  readonly groups: Map<number, unknown>
  readonly calls: (readonly unknown[])[]
  failure: Error | null
}

export function installEsxExports(): FakeEsx {
  const esx: FakeEsx = { groups: new Map(), calls: [], failure: null }
  vi.stubGlobal('exports', {
    es_extended: {
      RunStaticPlayerMethod: (...args: unknown[]) => {
        esx.calls.push(args)
        if (esx.failure !== null) throw esx.failure
        return esx.groups.get(Number(args[0]))
      },
    },
  })
  return esx
}

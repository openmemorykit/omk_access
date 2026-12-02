import { installNatives, type NativeRecorder } from '@openmemorykit/core/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SqlCallTimeout, type SqlClient } from '../../../src/server/application/ports'
import { MYSQL_CALL_TIMEOUT_MS, OXMYSQL_RESOURCE, OxmysqlFailure, createOxmysqlClient } from '../../../src/server/infrastructure/oxmysql-client'
import { createFakeTimer, type FakeTimer } from '../../support/fake-timer'

const CURRENT_RESOURCE = 'omk_access'
const SELECT = { sql: 'SELECT `identifier` FROM `omk_access_records` WHERE `identifier` = ?', parameters: ['license:0123456789abcdef0123456789abcdef01234567'] }
const DELETE = { sql: 'DELETE FROM `omk_access_records` WHERE `identifier` = ?', parameters: ['license:0123456789abcdef0123456789abcdef01234567'] }
const UPSERT = { sql: 'INSERT INTO `omk_access_settings` (`id`, `queue_enabled`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `queue_enabled` = VALUES(`queue_enabled`)', parameters: [1, true] }

type OxmysqlCallback = (result: unknown, error?: unknown) => void

interface OxmysqlCall {
  readonly method: string
  readonly args: readonly unknown[]
  readonly callback: OxmysqlCallback
}

interface FakeOxmysql {
  readonly calls: OxmysqlCall[]
  state: string
  throwOnCall: boolean
  answer(result: unknown, error?: unknown): void
}

function installOxmysql(): { readonly oxmysql: FakeOxmysql, readonly natives: NativeRecorder } {
  const oxmysql: FakeOxmysql = {
    calls: [],
    state: 'started',
    throwOnCall: false,
    answer(result, error) {
      const call = oxmysql.calls.at(-1)
      if (call === undefined) throw new Error('oxmysql was never called')
      if (error === undefined) call.callback(result)
      else call.callback(result, error)
    },
  }
  const method = (name: string) => (...args: unknown[]) => {
    if (oxmysql.throwOnCall) throw new Error('No such export query in resource oxmysql')
    oxmysql.calls.push({ method: name, args: args.filter((arg) => typeof arg !== 'function'), callback: args[2] as OxmysqlCallback })
  }
  vi.stubGlobal('exports', { [OXMYSQL_RESOURCE]: { query: method('query'), update: method('update'), transaction: method('transaction') } })
  const natives = installNatives({
    GetResourceState: (resource: string) => (resource === OXMYSQL_RESOURCE ? oxmysql.state : 'missing'),
    GetCurrentResourceName: () => CURRENT_RESOURCE,
  })
  return { oxmysql, natives }
}

let oxmysql: FakeOxmysql
let natives: NativeRecorder
let timer: FakeTimer
let client: SqlClient

beforeEach(() => {
  ({ oxmysql, natives } = installOxmysql())
  timer = createFakeTimer()
  client = createOxmysqlClient(timer)
})

afterEach(() => {
  natives.restore()
  vi.unstubAllGlobals()
})

describe('oxmysql client: readiness', () => {
  it('is ready only while oxmysql is started', () => {
    expect(client.ready()).toBe(true)
    oxmysql.state = 'starting'
    expect(client.ready()).toBe(false)
    oxmysql.state = 'stopped'
    expect(client.ready()).toBe(false)
    expect(natives.callsOf('GetResourceState')).toEqual([[OXMYSQL_RESOURCE], [OXMYSQL_RESOURCE], [OXMYSQL_RESOURCE]])
  })

  it('rejects every call while oxmysql is not started, without calling it', async () => {
    oxmysql.state = 'missing'
    await expect(client.query(SELECT)).rejects.toThrow(OxmysqlFailure.NotStarted)
    await expect(client.execute(DELETE)).rejects.toThrow(OxmysqlFailure.NotStarted)
    await expect(client.transaction([DELETE])).rejects.toThrow(OxmysqlFailure.NotStarted)
    expect(oxmysql.calls).toEqual([])
  })

  it('rejects when the export cannot be called', async () => {
    oxmysql.throwOnCall = true
    await expect(client.query(SELECT)).rejects.toThrow('No such export')
    expect(timer.pending()).toBe(0)
  })
})

describe('oxmysql client: calls', () => {
  it('sends a query with its placeholders, its parameter list, the resource name and the promise flag', async () => {
    const rows = client.query(SELECT)
    expect(oxmysql.calls).toEqual([{ method: 'query', args: [SELECT.sql, SELECT.parameters, CURRENT_RESOURCE, true], callback: expect.any(Function) as unknown }])
    oxmysql.answer([{ identifier: SELECT.parameters[0] }])
    await expect(rows).resolves.toEqual([{ identifier: SELECT.parameters[0] }])
    expect(timer.pending()).toBe(0)
  })

  it('runs an execute through update and resolves the affected rows', async () => {
    const affected = client.execute(UPSERT)
    expect(oxmysql.calls).toEqual([{ method: 'update', args: [UPSERT.sql, UPSERT.parameters, CURRENT_RESOURCE, true], callback: expect.any(Function) as unknown }])
    oxmysql.answer(2)
    await expect(affected).resolves.toBe(2)
  })

  it('sends a transaction as a list of query and parameters, and resolves what oxmysql answers', async () => {
    const committed = client.transaction([DELETE, UPSERT])
    expect(oxmysql.calls).toEqual([{
      method: 'transaction',
      args: [[{ query: DELETE.sql, parameters: DELETE.parameters }, { query: UPSERT.sql, parameters: UPSERT.parameters }], [], CURRENT_RESOURCE, true],
      callback: expect.any(Function) as unknown,
    }])
    oxmysql.answer(false)
    await expect(committed).resolves.toBe(false)
  })

  it('rejects when oxmysql answers an error as the second argument', async () => {
    const rows = client.query(SELECT)
    oxmysql.answer(null, 'Table \'omk_access_records\' doesn\'t exist')
    await expect(rows).rejects.toThrow('Table \'omk_access_records\' doesn\'t exist')
    await expect(rows).rejects.not.toBeInstanceOf(SqlCallTimeout)
    expect(timer.pending()).toBe(0)
  })

  it.each([
    ['a query that answers no row list', (sql: SqlClient) => sql.query(SELECT), { affectedRows: 0 }],
    ['a query that answers a row that is not an object', (sql: SqlClient) => sql.query(SELECT), [1]],
    ['an execute that answers no number', (sql: SqlClient) => sql.execute(DELETE), null],
    ['a transaction that answers no boolean', (sql: SqlClient) => sql.transaction([DELETE]), 1],
  ])('rejects %s', async (_case, call, answer) => {
    const pending = call(client)
    oxmysql.answer(answer)
    await expect(pending).rejects.toThrow(OxmysqlFailure.UnexpectedResult)
  })
})

describe('oxmysql client: call timeout', () => {
  it('rejects once the call timeout has passed without an answer', async () => {
    const rows = client.query(SELECT)
    expect(timer.delays).toEqual([MYSQL_CALL_TIMEOUT_MS])
    timer.advance(MYSQL_CALL_TIMEOUT_MS - 1)
    let settled = false
    void rows.then(() => { settled = true }, () => { settled = true })
    await Promise.resolve()
    expect(settled).toBe(false)
    timer.advance(1)
    await expect(rows).rejects.toBeInstanceOf(SqlCallTimeout)
    await expect(rows).rejects.toMatchObject({ name: 'SqlCallTimeout' })
  })

  it('reports the late success of the original call after the timeout', async () => {
    const affected = client.execute(DELETE)
    timer.advance(MYSQL_CALL_TIMEOUT_MS)
    const timeout = await affected.catch((error: unknown) => error)
    expect(timeout).toBeInstanceOf(SqlCallTimeout)
    oxmysql.answer(1)
    await expect((timeout as SqlCallTimeout).lateOutcome).resolves.toEqual({ ok: true, value: 1 })
  })

  it('reports the late error of the original call after the timeout, without rejecting', async () => {
    const affected = client.execute(DELETE)
    timer.advance(MYSQL_CALL_TIMEOUT_MS)
    const timeout = await affected.catch((error: unknown) => error)
    oxmysql.answer(null, 'Lock wait timeout exceeded')
    const late = await (timeout as SqlCallTimeout).lateOutcome
    expect(late.ok).toBe(false)
    expect(late.ok ? null : String(late.error)).toContain('Lock wait timeout exceeded')
  })

  it('ignores an answer that arrives twice', async () => {
    const rows = client.query(SELECT)
    oxmysql.answer([])
    oxmysql.answer(null, 'second answer')
    await expect(rows).resolves.toEqual([])
  })
})

import { beforeEach, describe, expect, it } from 'vitest'
import { DATABASE_NEVER_STARTED, MYSQL_START_POLL_MS, MYSQL_START_WAIT_MS, openRepository } from '../../../../src/server/infrastructure/open-repository'
import { StorageKind } from '../../../../src/server/infrastructure/storage-kind'
import { FakeLog, LICENSE_IDENTIFIER, LogLineKind, START } from '../../../support/fake-ports'
import { createFakeSqlClient, type FakeSqlClient } from '../../../support/fake-sql-client'
import { createFakeTimer, type FakeTimer } from '../../../support/fake-timer'
import { createMemoryKvp, type MemoryKvp } from '../../../support/memory-kvp'

let sql: FakeSqlClient
let store: MemoryKvp
let timer: FakeTimer
let log: FakeLog

beforeEach(() => {
  sql = createFakeSqlClient()
  store = createMemoryKvp()
  timer = createFakeTimer()
  log = new FakeLog()
})

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('opening the storage', () => {
  it('opens the KVP without touching the database, with no write waiting', async () => {
    store.values.set(`player:${LICENSE_IDENTIFIER}`, JSON.stringify({ label: 'Alex', allowed: true, priority: null, addedBy: 'console', addedAt: START }))
    const repository = await openRepository(StorageKind.Kvp, { store, sql, timer }, log)
    expect(repository.load().records).toHaveLength(1)
    expect(repository.pendingWrites()).toBe(0)
    expect(sql.calls).toEqual([])
  })

  it('opens MySQL at once when oxmysql is started, without a waiting line', async () => {
    sql.started = true
    const repository = await openRepository(StorageKind.Mysql, { store, sql, timer }, log)
    expect(repository.load()).toEqual({ records: [], settings: null })
    expect(log.lines).toEqual([])
  })

  it('waits for oxmysql, checking every half second, and opens MySQL once it starts within the wait', async () => {
    let opened = false
    void openRepository(StorageKind.Mysql, { store, sql, timer }, log).then(() => { opened = true })
    expect(log.kinds()).toEqual([LogLineKind.StorageWait])
    expect(log.lines).toEqual([{ kind: LogLineKind.StorageWait, waitMs: MYSQL_START_WAIT_MS }])
    timer.advance(MYSQL_START_WAIT_MS - MYSQL_START_POLL_MS)
    await settle()
    expect(opened).toBe(false)
    expect(sql.calls).toEqual([])
    sql.started = true
    timer.advance(MYSQL_START_POLL_MS)
    await settle()
    expect(opened).toBe(true)
    expect(new Set(timer.delays)).toEqual(new Set([MYSQL_START_POLL_MS]))
  })

  it('rejects once oxmysql has not started within 30 s', async () => {
    const opening = openRepository(StorageKind.Mysql, { store, sql, timer }, log)
    timer.advance(MYSQL_START_WAIT_MS)
    await expect(opening).rejects.toThrow(DATABASE_NEVER_STARTED)
    expect(timer.pending()).toBe(0)
    expect(sql.calls).toEqual([])
  })
})

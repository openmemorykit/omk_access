import { beforeEach, describe, expect, it } from 'vitest'
import { deleteRecordStatement, upsertRecordStatement, upsertSettingsStatement } from '../../../../src/server/infrastructure/mysql/mysql-statements'
import { MYSQL_CALL_TIMEOUT_MS } from '../../../../src/server/infrastructure/oxmysql-client'
import { createWriteJournal } from '../../../../src/server/infrastructure/mysql/write-journal'
import { WriteKind, type WriteOperation } from '../../../../src/server/infrastructure/mysql/write-operation'
import { WRITE_RETRY_FIRST_MS, WRITE_RETRY_MAX_MS, createWriteQueue, type WriteQueue } from '../../../../src/server/infrastructure/mysql/write-queue'
import { FakeLog, LICENSE_IDENTIFIER, LogLineKind, OTHER_LICENSE, recordOf } from '../../../support/fake-ports'
import { createFakeSqlClient, SqlMethod, type FakeSqlClient, type HeldCall } from '../../../support/fake-sql-client'
import { createFakeTimer, type FakeTimer } from '../../../support/fake-timer'
import { createMemoryKvp, type MemoryKvp } from '../../../support/memory-kvp'

const SAVE: WriteOperation = { kind: WriteKind.SaveRecord, record: recordOf(LICENSE_IDENTIFIER) }
const DELETE: WriteOperation = { kind: WriteKind.DeleteRecord, identifier: OTHER_LICENSE }
const SETTINGS: WriteOperation = { kind: WriteKind.SaveSettings, settings: { whitelistEnabled: true, queueEnabled: false } }

let sql: FakeSqlClient
let kvp: MemoryKvp
let timer: FakeTimer
let log: FakeLog
let queue: WriteQueue

beforeEach(() => {
  sql = createFakeSqlClient()
  sql.started = true
  kvp = createMemoryKvp()
  timer = createFakeTimer()
  log = new FakeLog()
  queue = createWriteQueue({ sql, journal: createWriteJournal(kvp, []), timer, log })
})

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))
const executed = (): readonly string[] => sql.sqlOf(SqlMethod.Execute)
const journalKeys = (): readonly string[] => [...kvp.values.keys()]

function nextHeld(): HeldCall {
  const call = sql.held.shift()
  if (call === undefined) throw new Error('no call is held')
  return call
}

describe('write queue: order', () => {
  it('sends three writes in their order, the second only once the first has finished', async () => {
    sql.holdExecutes = true
    queue.write(SAVE)
    queue.write(DELETE)
    queue.write(SETTINGS)
    expect(executed()).toEqual([upsertRecordStatement(SAVE.record).sql])
    expect(queue.size()).toBe(3)
    nextHeld().succeed()
    await settle()
    expect(sql.statements().slice(1)).toEqual([deleteRecordStatement(OTHER_LICENSE)])
    nextHeld().succeed()
    await settle()
    nextHeld().succeed()
    await settle()
    expect(sql.statements()).toEqual([upsertRecordStatement(SAVE.record), deleteRecordStatement(OTHER_LICENSE), upsertSettingsStatement(SETTINGS.settings)])
    expect(queue.size()).toBe(0)
  })

  it('writes each operation in the journal before sending it, and removes it once the database confirms', async () => {
    sql.holdExecutes = true
    const keysAtSend: (readonly string[])[] = []
    const watched = createWriteQueue({ sql: { ...sql, execute: (statement) => { keysAtSend.push(journalKeys()); return sql.execute(statement) } }, journal: createWriteJournal(kvp, []), timer, log })
    watched.write(SAVE)
    expect(keysAtSend).toEqual([['pending:1']])
    expect(JSON.parse(kvp.getString('pending:1') ?? '')).toEqual(SAVE)
    nextHeld().succeed()
    await settle()
    expect(journalKeys()).toEqual([])
  })

  it('sends nothing and throws when the journal cannot be written', () => {
    kvp.failWrites = true
    expect(() => queue.write(SAVE)).toThrow('SetResourceKvp failed')
    expect(executed()).toEqual([])
    expect(queue.size()).toBe(0)
  })
})

describe('write queue: failures', () => {
  it('keeps a failed delete at the head, tries it again after a second, then sends the next one', async () => {
    sql.database.records.set(OTHER_LICENSE, { identifier: OTHER_LICENSE })
    sql.executeFailures.push('Lock wait timeout exceeded')
    queue.write(DELETE)
    queue.write(SAVE)
    await settle()
    expect(executed()).toEqual([deleteRecordStatement(OTHER_LICENSE).sql])
    expect(log.lines).toEqual([{ kind: LogLineKind.StorageRetry, error: new Error('Lock wait timeout exceeded'), delayMs: WRITE_RETRY_FIRST_MS }])
    timer.advance(WRITE_RETRY_FIRST_MS - 1)
    await settle()
    expect(executed()).toHaveLength(1)
    timer.advance(1)
    await settle()
    expect(sql.database.records.has(OTHER_LICENSE)).toBe(false)
    expect(executed()).toEqual([deleteRecordStatement(OTHER_LICENSE).sql, deleteRecordStatement(OTHER_LICENSE).sql, upsertRecordStatement(SAVE.record).sql])
    expect(journalKeys()).toEqual([])
  })

  it('doubles the wait at each new failure, up to a minute, and starts again from a second after a success', async () => {
    sql.executeFailures.push(...Array.from({ length: 8 }, () => 'server has gone away'))
    queue.write(SAVE)
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await settle()
      timer.advance(WRITE_RETRY_MAX_MS)
    }
    await settle()
    expect(timer.delays).toEqual([1000, 2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000])
    sql.executeFailures.push('server has gone away')
    queue.write(DELETE)
    await settle()
    expect(timer.delays.at(-1)).toBe(WRITE_RETRY_FIRST_MS)
  })

  it('sends nothing again after a timeout, waits for the late success of the original call, then sends the next one', async () => {
    sql.holdExecutes = true
    queue.write(SAVE)
    queue.write(DELETE)
    const late = nextHeld().timeOut()
    await settle()
    expect(log.lines).toEqual([{ kind: LogLineKind.StorageSlow, timeoutMs: MYSQL_CALL_TIMEOUT_MS }])
    timer.advance(WRITE_RETRY_MAX_MS * 10)
    await settle()
    expect(executed()).toHaveLength(1)
    late.succeedLate()
    await settle()
    expect(executed()).toEqual([upsertRecordStatement(SAVE.record).sql, deleteRecordStatement(OTHER_LICENSE).sql])
    expect(journalKeys()).toEqual(['pending:2'])
  })

  it('tries again after a timeout followed by a late error', async () => {
    sql.holdExecutes = true
    queue.write(SAVE)
    nextHeld().timeOut().failLate('Deadlock found')
    await settle()
    expect(log.kinds()).toEqual([LogLineKind.StorageSlow, LogLineKind.StorageRetry])
    timer.advance(WRITE_RETRY_FIRST_MS)
    await settle()
    expect(executed()).toEqual([upsertRecordStatement(SAVE.record).sql, upsertRecordStatement(SAVE.record).sql])
    nextHeld().succeed()
    await settle()
    expect(queue.size()).toBe(0)
  })

  it('stops on a confirmed write whose journal entry cannot be removed, tries the removal again, then sends the next one (t10 M2)', async () => {
    let removalFails = true
    const flakyStore = { ...kvp, delete: (key: string) => { if (removalFails) throw new Error('DeleteResourceKvp failed'); kvp.delete(key) } }
    queue = createWriteQueue({ sql, journal: createWriteJournal(flakyStore, []), timer, log })
    queue.write(SAVE)
    queue.write(DELETE)
    await settle()
    expect(executed()).toEqual([upsertRecordStatement(recordOf(LICENSE_IDENTIFIER)).sql])
    expect(journalKeys()).toEqual(['pending:1', 'pending:2'])
    expect(log.kinds()).toEqual([LogLineKind.StorageFailure])
    removalFails = false
    timer.advance(WRITE_RETRY_FIRST_MS)
    await settle()
    expect(executed()).toEqual([upsertRecordStatement(recordOf(LICENSE_IDENTIFIER)).sql, deleteRecordStatement(OTHER_LICENSE).sql])
    expect(journalKeys()).toEqual([])
    expect(queue.size()).toBe(0)
  })
})

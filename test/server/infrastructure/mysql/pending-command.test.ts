import type { KvpStore } from '@openmemorykit/core/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { COPY_NEEDED_ERROR, PENDING_ON_EMPTY_TABLES_ERROR, PENDING_UNREADABLE_ERROR, createMysqlAccessRepository } from '../../../../src/server/infrastructure/mysql-repository'
import { createLineWriter } from '../../../../src/server/infrastructure/line-writer'
import { createPendingCommand, type PendingCommand } from '../../../../src/server/infrastructure/pending-command'
import { StartState } from '../../../../src/server/infrastructure/start-state'
import { RecordSql, SettingsSql } from '../../../../src/server/infrastructure/mysql/mysql-statements'
import { WriteKind } from '../../../../src/server/infrastructure/mysql/write-operation'
import type { MessageKey } from '../../../../src/shared/message-key'
import { ADMIN, CONSOLE, FakeLog, LICENSE_IDENTIFIER, OTHER_LICENSE, START, THIRD_LICENSE, recordOf } from '../../../support/fake-ports'
import { createFakeSqlClient, SqlMethod, type FakeSqlClient } from '../../../support/fake-sql-client'
import { createFakeTimer } from '../../../support/fake-timer'
import { createMemoryKvp, type MemoryKvp } from '../../../support/memory-kvp'
import { translateEnglish } from '../../../support/translate'

const ROW = { identifier: LICENSE_IDENTIFIER, label: 'Alex', allowed: true, priority: null, added_by: 'console', added_at: START }
const STORED_RECORD = JSON.stringify({ label: 'Alex', allowed: true, priority: null, addedBy: 'console', addedAt: START })
const SETTINGS = { whitelistEnabled: true, queueEnabled: true }
const saveOf = (identifier: string): string => JSON.stringify({ kind: WriteKind.SaveRecord, record: recordOf(identifier) })
const removalOf = (identifier: string): string => JSON.stringify({ kind: WriteKind.DeleteRecord, identifier })
const SETTINGS_WRITE = JSON.stringify({ kind: WriteKind.SaveSettings, settings: SETTINGS })

let sql: FakeSqlClient
let kvp: MemoryKvp
let lines: string[]

beforeEach(() => {
  sql = createFakeSqlClient()
  sql.started = true
  kvp = createMemoryKvp()
  lines = []
})

const say = createLineWriter((line) => void lines.push(line), translateEnglish)
const text = (key: MessageKey, values: Record<string, string | number> = {}): string => translateEnglish(key, values)
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))
const restart = (): ReturnType<typeof createMysqlAccessRepository> => createMysqlAccessRepository(sql, kvp, createFakeTimer(), new FakeLog())
const loadAtRestart = async (): Promise<() => unknown> => {
  const repository = await restart()
  return () => repository.load()
}
const pendingKeys = (): readonly string[] => [...kvp.keysWithPrefix('pending:')].sort()
const commandIn = (startState: StartState, store: KvpStore = kvp): PendingCommand => createPendingCommand({ startState, store, sql })
const wordsOf = (line: string): readonly string[] => line.split(' ').filter((word) => word.length > 0)

async function run(command: PendingCommand, line: string, actor = CONSOLE): Promise<readonly string[]> {
  const start = lines.length
  await command.run(actor, wordsOf(line), say)
  return lines.slice(start)
}

function journal(...values: readonly string[]): void {
  values.forEach((value, index) => { kvp.setString(`pending:${index + 1}`, value) })
}

describe('storage pending: listing', () => {
  it('lists kind and identifier of each write, neutralises colour codes, and says whether a settings write is there', async () => {
    journal(saveOf('license:^1colour'), removalOf(OTHER_LICENSE))
    expect(await run(commandIn(StartState.PendingOnEmptyTables), '')).toEqual([
      text('storage.pendingCount', { count: 2 }),
      text('storage.pendingEntry', { number: 1, kind: 'save', identifier: 'license:^ 1colour' }),
      text('storage.pendingEntry', { number: 2, kind: 'delete', identifier: OTHER_LICENSE }),
      text('storage.pendingNoSettings'),
    ])
  })

  it('shows a settings write, and the unreadable keys after the readable writes', async () => {
    journal(SETTINGS_WRITE, '{')
    expect(await run(commandIn(StartState.PendingUnreadable), '')).toEqual([
      text('storage.pendingCount', { count: 2 }),
      text('storage.pendingEntrySettings', { number: 1 }),
      text('storage.pendingUnreadableKey', { key: 'pending:2' }),
      text('storage.pendingHasSettings'),
    ])
  })

  it('shows 20 lines at most, then how many more there are', async () => {
    journal(...Array.from({ length: 25 }, (_unused, index) => saveOf(`license:${String(index).padStart(40, '0')}`)))
    const said = await run(commandIn(StartState.PendingOnEmptyTables), '')
    expect(said).toHaveLength(23)
    expect(said[0]).toBe(text('storage.pendingCount', { count: 25 }))
    expect(said[20]).toBe(text('storage.pendingEntry', { number: 20, kind: 'save', identifier: `license:${'19'.padStart(40, '0')}` }))
    expect(said[21]).toBe(text('storage.pendingMore', { count: 5 }))
  })

  it('lists in every start state, reading only', async () => {
    journal(removalOf(OTHER_LICENSE))
    for (const startState of Object.values(StartState)) expect(await run(commandIn(startState), '')).toHaveLength(3)
    expect(sql.calls).toEqual([])
    expect(pendingKeys()).toEqual(['pending:1'])
  })

  it('refuses a player, even one with the admin permission', async () => {
    journal(removalOf(OTHER_LICENSE))
    const command = commandIn(StartState.PendingOnEmptyTables)
    expect(await run(command, '', ADMIN)).toEqual([text('storage.pendingRefusedPlayer')])
    expect(await run(command, 'drop 1', ADMIN)).toEqual([text('storage.pendingRefusedPlayer')])
    expect(pendingKeys()).toEqual(['pending:1'])
  })

  it.each(['drop', 'drop two', 'drop 0', 'drop 1 2', 'erase 1', 'replay -1'])('answers with the usage for "%s"', async (line) => {
    journal(removalOf(OTHER_LICENSE))
    expect(await run(commandIn(StartState.PendingOnEmptyTables), line)).toEqual([text('storage.pendingUsage')])
    expect(pendingKeys()).toEqual(['pending:1'])
  })
})

describe('storage pending: refusals by start state', () => {
  it.each([StartState.Open, StartState.Refused, StartState.PendingUnreadable])('refuses drop and replay in the %s state, and keeps the key', async (startState) => {
    journal(removalOf(OTHER_LICENSE))
    const command = commandIn(startState)
    expect(await run(command, 'drop 1')).toEqual([text('storage.pendingNotOnEmptyTables')])
    expect(await run(command, 'replay 1')).toEqual([text('storage.pendingNotOnEmptyTables')])
    expect(sql.calls).toEqual([])
    expect(pendingKeys()).toEqual(['pending:1'])
  })

  it.each([StartState.Open, StartState.Refused, StartState.PendingOnEmptyTables])('refuses drop-unreadable in the %s state', async (startState) => {
    journal('{')
    expect(await run(commandIn(startState), 'drop-unreadable 1')).toEqual([text('storage.pendingNotUnreadable')])
    expect(pendingKeys()).toEqual(['pending:1'])
  })

  it('refuses a count that is not the journal one, and erases nothing', async () => {
    journal(saveOf(LICENSE_IDENTIFIER), removalOf(OTHER_LICENSE))
    const command = commandIn(StartState.PendingOnEmptyTables)
    expect(await run(command, 'drop 3')).toEqual([text('storage.pendingCountChanged', { count: 2 })])
    expect(await run(command, 'replay 1')).toEqual([text('storage.pendingCountChanged', { count: 2 })])
    expect(sql.calls).toEqual([])
    expect(pendingKeys()).toEqual(['pending:1', 'pending:2'])
  })

  it('counts the journal for the status', () => {
    journal(saveOf(LICENSE_IDENTIFIER), '{')
    expect(commandIn(StartState.Refused).count()).toBe(2)
  })
})

describe('storage pending drop', () => {
  it('erases the keys, says the KVP keeps the list from before MySQL, and the next start asks for the copy when the KVP holds records', async () => {
    journal(saveOf(LICENSE_IDENTIFIER), removalOf(OTHER_LICENSE))
    kvp.setString(`player:${OTHER_LICENSE}`, STORED_RECORD)
    expect(await run(commandIn(StartState.PendingOnEmptyTables), 'drop 2')).toEqual([text('storage.pendingDropped', { count: 2 }), text('storage.pendingDropCopyNext')])
    expect(lines[0]).toContain('restart omk_access')
    expect(lines[0]).toContain('before MySQL')
    expect(pendingKeys()).toEqual([])
    expect(sql.calls).toEqual([])
    expect(await loadAtRestart()).toThrow(COPY_NEEDED_ERROR)
  })

  it('leads to an empty start with the whitelist OFF when the KVP is empty', async () => {
    journal(saveOf(LICENSE_IDENTIFIER), removalOf(OTHER_LICENSE))
    expect(await run(commandIn(StartState.PendingOnEmptyTables), 'drop 2')).toEqual([text('storage.pendingDropped', { count: 2 }), text('storage.pendingDropEmptyStart')])
    const repository = await restart()
    expect(repository.load()).toEqual({ records: [], settings: null })
  })

  it('stops and says which key stayed when an erase throws', async () => {
    journal(saveOf(LICENSE_IDENTIFIER))
    const store: KvpStore = { ...kvp, delete: () => { throw new Error('DeleteResourceKvp failed') } }
    expect(await run(commandIn(StartState.PendingOnEmptyTables, store), 'drop 1')).toEqual([text('storage.pendingKeyStuck', { key: 'pending:1', error: 'Error: DeleteResourceKvp failed' })])
    expect(pendingKeys()).toEqual(['pending:1'])
  })
})

describe('storage pending drop-unreadable', () => {
  it('erases the unreadable key only; the next start replays the removal and the player stays out', async () => {
    sql.database.records.set(LICENSE_IDENTIFIER, ROW)
    sql.database.records.set(OTHER_LICENSE, { ...ROW, identifier: OTHER_LICENSE })
    journal(removalOf(OTHER_LICENSE), '{')
    expect(await loadAtRestart()).toThrow(PENDING_UNREADABLE_ERROR)
    const command = commandIn(StartState.PendingUnreadable)
    expect(await run(command, 'drop 2')).toEqual([text('storage.pendingNotOnEmptyTables')])
    expect(await run(command, 'replay 2')).toEqual([text('storage.pendingNotOnEmptyTables')])
    expect(await run(command, 'drop-unreadable 2')).toEqual([text('storage.pendingCountChanged', { count: 1 })])
    expect(await run(command, 'drop-unreadable 1')).toEqual([text('storage.pendingUnreadableDropped', { count: 1 })])
    expect(pendingKeys()).toEqual(['pending:1'])
    const repository = await restart()
    expect(repository.load().records.map((record) => record.identifier)).toEqual([LICENSE_IDENTIFIER])
    expect(pendingKeys()).toEqual([])
  })

  it('leads to the empty-tables state at the next start when the tables are empty', async () => {
    journal(removalOf(OTHER_LICENSE), '{')
    expect(await run(commandIn(StartState.PendingUnreadable), 'drop-unreadable 1')).toEqual([text('storage.pendingUnreadableDropped', { count: 1 })])
    expect(await loadAtRestart()).toThrow(PENDING_ON_EMPTY_TABLES_ERROR)
  })
})

describe('storage pending replay', () => {
  it('writes in order, removes each key after its write, and says the whitelist will start OFF without a settings write', async () => {
    journal(saveOf(LICENSE_IDENTIFIER), removalOf(OTHER_LICENSE))
    const command = commandIn(StartState.PendingOnEmptyTables)
    const keysAtEachWrite: (readonly string[])[] = []
    const execute = sql.execute.bind(sql)
    sql.execute = (statement) => { keysAtEachWrite.push(pendingKeys()); return execute(statement) }
    expect(await run(command, 'replay 2')).toEqual([text('storage.pendingReplayed', { count: 2 }), text('storage.pendingReplayWhitelistOff')])
    expect(sql.sqlOf(SqlMethod.Execute)).toEqual([RecordSql.Upsert, RecordSql.Delete])
    expect(keysAtEachWrite).toEqual([['pending:1', 'pending:2'], ['pending:2']])
    expect(lines[0]).toContain('restart omk_access')
    expect(lines[1]).toContain('omk_access whitelist on')
    expect(pendingKeys()).toEqual([])
  })

  it('takes the settings back at the next start when the journal holds them', async () => {
    journal(saveOf(LICENSE_IDENTIFIER), SETTINGS_WRITE)
    expect(await run(commandIn(StartState.PendingOnEmptyTables), 'replay 2')).toEqual([text('storage.pendingReplayed', { count: 2 })])
    expect(sql.sqlOf(SqlMethod.Execute)).toEqual([RecordSql.Upsert, SettingsSql.Upsert])
    expect((await restart()).load()).toEqual({ records: [recordOf(LICENSE_IDENTIFIER)], settings: SETTINGS })
  })

  it('stops on an SQL error, keeps the keys left and says so; replay 1 then finishes', async () => {
    journal(saveOf(LICENSE_IDENTIFIER), saveOf(OTHER_LICENSE))
    const command = commandIn(StartState.PendingOnEmptyTables)
    sql.execute = failingSecondCall(sql.execute.bind(sql))
    expect(await run(command, 'replay 2')).toEqual([text('storage.pendingStopped', { left: 1, error: 'Error: Connection lost' })])
    expect(pendingKeys()).toEqual(['pending:2'])
    expect(await run(command, 'replay 1')).toEqual([text('storage.pendingReplayed', { count: 1 }), text('storage.pendingReplayWhitelistOff')])
    expect([...sql.database.records.keys()]).toEqual([LICENSE_IDENTIFIER, OTHER_LICENSE])
  })

  it('announces the copy when only removals are replayed and the KVP holds records', async () => {
    journal(removalOf(OTHER_LICENSE))
    kvp.setString(`player:${THIRD_LICENSE}`, STORED_RECORD)
    expect(await run(commandIn(StartState.PendingOnEmptyTables), 'replay 1')).toEqual([text('storage.pendingReplayed', { count: 1 }), text('storage.pendingReplayedRemovalsCopy')])
    expect(await loadAtRestart()).toThrow(COPY_NEEDED_ERROR)
  })

  it('announces an empty start with the whitelist OFF when only removals are replayed and the KVP is empty', async () => {
    journal(removalOf(OTHER_LICENSE))
    expect(await run(commandIn(StartState.PendingOnEmptyTables), 'replay 1')).toEqual([text('storage.pendingReplayed', { count: 1 }), text('storage.pendingReplayedRemovalsEmpty')])
    expect(lines[1]).toContain('omk_access whitelist on')
  })

  it('stops when a key removal throws, before any further write', async () => {
    journal(saveOf(LICENSE_IDENTIFIER), saveOf(OTHER_LICENSE))
    const store: KvpStore = { ...kvp, delete: () => { throw new Error('DeleteResourceKvp failed') } }
    expect(await run(commandIn(StartState.PendingOnEmptyTables, store), 'replay 2')).toEqual([text('storage.pendingKeyStuck', { key: 'pending:1', error: 'Error: DeleteResourceKvp failed' })])
    expect(sql.sqlOf(SqlMethod.Execute)).toEqual([RecordSql.Upsert])
    expect(pendingKeys()).toEqual(['pending:1', 'pending:2'])
  })
})

describe('storage pending replay: slow writes and busy', () => {
  it('waits for a timed-out write: a late success removes its key and the next write goes after; a second command meanwhile is refused', async () => {
    journal(saveOf(LICENSE_IDENTIFIER), saveOf(OTHER_LICENSE))
    sql.holdExecutes = true
    const command = commandIn(StartState.PendingOnEmptyTables)
    const replaying = command.run(CONSOLE, ['replay', '2'], say)
    await settle()
    const late = sql.held[0]?.timeOut()
    await settle()
    expect(lines).toEqual([text('storage.pendingSlow')])
    expect(await run(command, 'replay 2')).toEqual([text('storage.pendingBusy')])
    expect(await run(command, 'drop 2')).toEqual([text('storage.pendingBusy')])
    expect(sql.held).toHaveLength(1)
    late?.succeedLate()
    await settle()
    expect(pendingKeys()).toEqual(['pending:2'])
    expect(sql.held).toHaveLength(2)
    sql.held[1]?.succeed()
    await replaying
    expect(lines.slice(-2)).toEqual([text('storage.pendingReplayed', { count: 2 }), text('storage.pendingReplayWhitelistOff')])
    expect(pendingKeys()).toEqual([])
  })

  it('stops on a late failure and frees the command', async () => {
    journal(saveOf(LICENSE_IDENTIFIER), saveOf(OTHER_LICENSE))
    sql.holdExecutes = true
    const command = commandIn(StartState.PendingOnEmptyTables)
    const replaying = command.run(CONSOLE, ['replay', '2'], say)
    await settle()
    sql.held[0]?.timeOut().failLate('Deadlock found')
    await replaying
    expect(lines).toEqual([text('storage.pendingSlow'), text('storage.pendingStopped', { left: 2, error: 'Error: Deadlock found' })])
    expect(sql.held).toHaveLength(1)
    expect(pendingKeys()).toEqual(['pending:1', 'pending:2'])
    expect(await run(command, 'replay 3')).toEqual([text('storage.pendingCountChanged', { count: 2 })])
  })
})

function failingSecondCall(execute: FakeSqlClient['execute']): FakeSqlClient['execute'] {
  let calls = 0
  return (statement) => {
    calls += 1
    return calls === 2 ? Promise.reject(new Error('Connection lost')) : execute(statement)
  }
}

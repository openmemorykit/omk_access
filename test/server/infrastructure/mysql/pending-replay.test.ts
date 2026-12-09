import type { KvpStore } from '@openmemorykit/core/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { COPY_NEEDED_ERROR } from '../../../../src/server/infrastructure/mysql-repository'
import { StartState } from '../../../../src/server/infrastructure/start-state'
import { RecordSql, SettingsSql } from '../../../../src/server/infrastructure/mysql/mysql-statements'
import { CONSOLE, LICENSE_IDENTIFIER, OTHER_LICENSE, THIRD_LICENSE, recordOf } from '../../../support/fake-ports'
import { SqlMethod, type FakeSqlClient } from '../../../support/fake-sql-client'
import { SETTINGS, SETTINGS_WRITE, STORED_RECORD, commandIn, journal, kvp, lines, loadAtRestart, pendingKeys, removalOf, resetPendingWorld, restart, run, saveOf, say, settle, sql, text } from '../../../support/pending-world'

beforeEach(resetPendingWorld)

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

  it('says what the tables hold after a partial replay, not what the last entries imply (t8 M1)', async () => {
    journal(saveOf(LICENSE_IDENTIFIER), removalOf(OTHER_LICENSE))
    kvp.setString(`player:${THIRD_LICENSE}`, STORED_RECORD)
    const command = commandIn(StartState.PendingOnEmptyTables)
    sql.execute = failingSecondCall(sql.execute.bind(sql))
    expect(await run(command, 'replay 2')).toEqual([text('storage.pendingStopped', { left: 1, error: 'Error: Connection lost' })])
    expect(await run(command, 'replay 1')).toEqual([text('storage.pendingReplayed', { count: 1 }), text('storage.pendingReplayWhitelistOff')])
    expect([...sql.database.records.keys()]).toEqual([LICENSE_IDENTIFIER])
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

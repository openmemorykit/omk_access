import type { KvpStore } from '@openmemorykit/core/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { COPY_NEEDED_ERROR, PENDING_ON_EMPTY_TABLES_ERROR, PENDING_UNREADABLE_ERROR } from '../../../../src/server/infrastructure/mysql-repository'
import { StartState } from '../../../../src/server/infrastructure/start-state'
import { ADMIN, LICENSE_IDENTIFIER, OTHER_LICENSE } from '../../../support/fake-ports'
import { ROW, STORED_RECORD, SETTINGS_WRITE, commandIn, journal, kvp, lines, loadAtRestart, pendingKeys, removalOf, resetPendingWorld, restart, run, saveOf, sql, text } from '../../../support/pending-world'

beforeEach(resetPendingWorld)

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

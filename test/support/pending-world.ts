import type { KvpStore } from '@openmemorykit/core/shared'
import { createMysqlAccessRepository } from '../../src/server/infrastructure/mysql-repository'
import { createLineWriter } from '../../src/server/infrastructure/line-writer'
import { createPendingCommand, type PendingCommand } from '../../src/server/infrastructure/pending-command'
import type { StartState } from '../../src/server/infrastructure/start-state'
import { WriteKind } from '../../src/server/infrastructure/mysql/write-operation'
import type { MessageKey } from '../../src/shared/message-key'
import { CONSOLE, FakeLog, LICENSE_IDENTIFIER, START, recordOf } from './fake-ports'
import { createFakeSqlClient, type FakeSqlClient } from './fake-sql-client'
import { createFakeTimer } from './fake-timer'
import { createMemoryKvp, type MemoryKvp } from './memory-kvp'
import { translateEnglish } from './translate'

export const ROW = { identifier: LICENSE_IDENTIFIER, label: 'Alex', allowed: true, priority: null, added_by: 'console', added_at: START }
export const STORED_RECORD = JSON.stringify({ label: 'Alex', allowed: true, priority: null, addedBy: 'console', addedAt: START })
export const SETTINGS = { whitelistEnabled: true, queueEnabled: true }
export const saveOf = (identifier: string): string => JSON.stringify({ kind: WriteKind.SaveRecord, record: recordOf(identifier) })
export const removalOf = (identifier: string): string => JSON.stringify({ kind: WriteKind.DeleteRecord, identifier })
export const SETTINGS_WRITE = JSON.stringify({ kind: WriteKind.SaveSettings, settings: SETTINGS })

export let sql: FakeSqlClient
export let kvp: MemoryKvp
export let lines: string[]

export function resetPendingWorld(): void {
  sql = createFakeSqlClient()
  sql.started = true
  kvp = createMemoryKvp()
  lines = []
}

export const say = createLineWriter((line) => void lines.push(line), translateEnglish)
export const text = (key: MessageKey, values: Record<string, string | number> = {}): string => translateEnglish(key, values)
export const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))
export const restart = (): ReturnType<typeof createMysqlAccessRepository> => createMysqlAccessRepository(sql, kvp, createFakeTimer(), new FakeLog())
export const loadAtRestart = async (): Promise<() => unknown> => {
  const repository = await restart()
  return () => repository.load()
}
export const pendingKeys = (): readonly string[] => [...kvp.keysWithPrefix('pending:')].sort()
export const commandIn = (startState: StartState, store: KvpStore = kvp): PendingCommand => createPendingCommand({ startState, store, sql })
const wordsOf = (line: string): readonly string[] => line.split(' ').filter((word) => word.length > 0)

export async function run(command: PendingCommand, line: string, actor = CONSOLE): Promise<readonly string[]> {
  const start = lines.length
  await command.run(actor, wordsOf(line), say)
  return lines.slice(start)
}

export function journal(...values: readonly string[]): void {
  values.forEach((value, index) => { kvp.setString(`pending:${index + 1}`, value) })
}

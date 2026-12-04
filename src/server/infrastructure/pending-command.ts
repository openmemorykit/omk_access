import type { KvpStore, ValueOf } from '@openmemorykit/core/shared'
import type { MessageKey } from '../../shared/message-key'
import { ActorKind, type Actor, type SqlClient } from '../application/ports'
import type { Values } from './line-writer'
import { kvpHoldsData } from './mysql/kvp-holds-data'
import { eraseKeys, replayPending } from './mysql/pending-replay'
import { JOURNAL_PREFIX, readJournal, type JournalReading } from './mysql/write-journal'
import { sayPendingList, type Say } from './pending-list'
import { StartState } from './start-state'

export interface PendingCommand {
  count(): number
  run(actor: Actor, args: readonly string[], say: Say): Promise<void>
}

export interface PendingCommandParts {
  readonly startState: StartState
  readonly store: KvpStore
  readonly sql: SqlClient
}

export const PendingAction = { Drop: 'drop', Replay: 'replay', DropUnreadable: 'drop-unreadable' } as const
type PendingAction = ValueOf<typeof PendingAction>

interface PendingOrder {
  readonly action: PendingAction
  readonly count: number
}

type Refusal = readonly [MessageKey, Values?]
type OrderHandler = (parts: PendingCommandParts, reading: JournalReading, say: Say) => Promise<void>

const ORDER_WORD_COUNT = 2
const POSITIVE_COUNT = /^[1-9]\d*$/
const PENDING_ACTIONS: readonly string[] = Object.values(PendingAction)

const REQUIRED_START_STATE: Readonly<Record<PendingAction, StartState>> = {
  [PendingAction.Drop]: StartState.PendingOnEmptyTables,
  [PendingAction.Replay]: StartState.PendingOnEmptyTables,
  [PendingAction.DropUnreadable]: StartState.PendingUnreadable,
}

const WRONG_START_STATE: Readonly<Record<PendingAction, MessageKey>> = {
  [PendingAction.Drop]: 'storage.pendingNotOnEmptyTables',
  [PendingAction.Replay]: 'storage.pendingNotOnEmptyTables',
  [PendingAction.DropUnreadable]: 'storage.pendingNotUnreadable',
}

function isPendingAction(word: string): word is PendingAction {
  return PENDING_ACTIONS.includes(word)
}

function orderOf(args: readonly string[]): PendingOrder | null {
  const [action, count] = args
  if (args.length !== ORDER_WORD_COUNT || action === undefined || count === undefined) return null
  if (!isPendingAction(action) || !POSITIVE_COUNT.test(count)) return null
  return { action, count: Number(count) }
}

function countFor(action: PendingAction, reading: JournalReading): number {
  return action === PendingAction.DropUnreadable ? reading.unreadableKeys.length : reading.entries.length
}

function dropJournal({ store }: PendingCommandParts, { entries }: JournalReading, say: Say): Promise<void> {
  if (!eraseKeys(store, entries.map((entry) => entry.key), say)) return Promise.resolve()
  say('storage.pendingDropped', { count: entries.length })
  say(kvpHoldsData(store) ? 'storage.pendingDropCopyNext' : 'storage.pendingDropEmptyStart')
  return Promise.resolve()
}

function dropUnreadableKeys({ store }: PendingCommandParts, { unreadableKeys }: JournalReading, say: Say): Promise<void> {
  if (eraseKeys(store, unreadableKeys, say)) say('storage.pendingUnreadableDropped', { count: unreadableKeys.length })
  return Promise.resolve()
}

const ORDER_HANDLERS: Readonly<Record<PendingAction, OrderHandler>> = {
  [PendingAction.Drop]: dropJournal,
  [PendingAction.DropUnreadable]: dropUnreadableKeys,
  [PendingAction.Replay]: ({ store, sql }, { entries }, say) => replayPending({ store, sql, say }, entries),
}

function refusalOf(parts: PendingCommandParts, order: PendingOrder, reading: JournalReading): Refusal | null {
  if (parts.startState !== REQUIRED_START_STATE[order.action]) return [WRONG_START_STATE[order.action]]
  const count = countFor(order.action, reading)
  return count === order.count ? null : ['storage.pendingCountChanged', { count }]
}

export function createPendingCommand(parts: PendingCommandParts): PendingCommand {
  let busy = false
  const carryOut = async (order: PendingOrder, say: Say): Promise<void> => {
    if (busy) return say('storage.pendingBusy')
    const reading = readJournal(parts.store)
    const refusal = refusalOf(parts, order, reading)
    if (refusal !== null) return say(...refusal)
    busy = true
    try {
      await ORDER_HANDLERS[order.action](parts, reading, say)
    } finally {
      busy = false
    }
  }
  return {
    count: () => parts.store.keysWithPrefix(JOURNAL_PREFIX).length,
    async run(actor, args, say) {
      if (actor.kind !== ActorKind.Console) return say('storage.pendingRefusedPlayer')
      if (args.length === 0) return sayPendingList(readJournal(parts.store), say)
      const order = orderOf(args)
      if (order === null) return say('storage.pendingUsage')
      await carryOut(order, say)
    },
  }
}

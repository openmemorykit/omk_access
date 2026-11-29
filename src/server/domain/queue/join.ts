import type { ValueOf } from '@openmemorykit/core/shared'
import { QUEUE_MAX } from '../../../shared'
import { inPassageOrder } from './order'
import type { QueueState, Room, WaitingPlayer } from './queue-state'
import { withEntry, withoutKey } from './readonly-maps'
import { isWithinReconnectGrace } from './reconnect-grace'

export const QueueJoinKind = { Enter: 'enter', Wait: 'wait', Full: 'full', Ignored: 'ignored' } as const
export type QueueJoinKind = ValueOf<typeof QueueJoinKind>

export type QueueJoin =
  | { readonly kind: typeof QueueJoinKind.Enter }
  | { readonly kind: typeof QueueJoinKind.Wait, readonly position: number, readonly total: number }
  | { readonly kind: typeof QueueJoinKind.Full }
  | { readonly kind: typeof QueueJoinKind.Ignored }

export interface JoinOutcome {
  readonly state: QueueState
  readonly result: QueueJoin
  readonly replaced: number | null
}

interface Arrival {
  readonly player: WaitingPlayer
  readonly recentlyLeft: ReadonlyMap<string, number>
}

function isAlreadyHeld(state: QueueState, source: number): boolean {
  return state.admitting.has(source) || state.waiting.some((player) => player.source === source)
}

function entryOfSameIdentifier(state: QueueState, identifier: string | null): WaitingPlayer | undefined {
  if (identifier === null) return undefined
  return state.waiting.find((player) => player.identifier === identifier)
}

function waitResult(waiting: readonly WaitingPlayer[], player: WaitingPlayer): QueueJoin {
  return { kind: QueueJoinKind.Wait, position: waiting.indexOf(player) + 1, total: waiting.length }
}

function replaceEntry(state: QueueState, previous: WaitingPlayer, player: WaitingPlayer): JoinOutcome {
  const successor: WaitingPlayer = { ...player, joinedAt: previous.joinedAt, returning: previous.returning }
  const waiting = inPassageOrder(state.waiting.map((entry) => (entry === previous ? successor : entry)))
  return { state: { ...state, waiting }, result: waitResult(waiting, successor), replaced: previous.source }
}

function arrivalOf(state: QueueState, player: WaitingPlayer, now: number, reconnectGraceMs: number): Arrival {
  const unchanged = { player, recentlyLeft: state.recentlyLeft }
  if (player.identifier === null) return unchanged
  const leftAt = state.recentlyLeft.get(player.identifier)
  if (leftAt === undefined || !isWithinReconnectGrace(leftAt, now, reconnectGraceMs)) return unchanged
  return { player: { ...player, returning: true }, recentlyLeft: withoutKey(state.recentlyLeft, player.identifier) }
}

function enterOrWait(state: QueueState, arrival: Arrival, room: Room, now: number): JoinOutcome {
  const { player, recentlyLeft } = arrival
  if (state.waiting.length === 0 && room.occupied < room.capacity) {
    const admitting = withEntry(state.admitting, player.source, now)
    return { state: { ...state, admitting, recentlyLeft }, result: { kind: QueueJoinKind.Enter }, replaced: null }
  }
  const waiting = inPassageOrder([...state.waiting, player])
  return { state: { ...state, waiting, recentlyLeft }, result: waitResult(waiting, player), replaced: null }
}

export function join(state: QueueState, player: WaitingPlayer, room: Room, now: number, reconnectGraceMs: number): JoinOutcome {
  if (isAlreadyHeld(state, player.source)) return { state, result: { kind: QueueJoinKind.Ignored }, replaced: null }
  const previous = entryOfSameIdentifier(state, player.identifier)
  if (previous !== undefined) return replaceEntry(state, previous, player)
  if (state.waiting.length >= QUEUE_MAX) return { state, result: { kind: QueueJoinKind.Full }, replaced: null }
  return enterOrWait(state, arrivalOf(state, player, now, reconnectGraceMs), room, now)
}

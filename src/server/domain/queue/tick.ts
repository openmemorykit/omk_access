import { isAdmissionHeld } from './held-places'
import type { QueueState, Room, WaitingPlayer } from './queue-state'
import { keepEntries } from './readonly-maps'
import { isWithinReconnectGrace } from './reconnect-grace'

export interface WaitingPosition {
  readonly position: number
  readonly total: number
  readonly waitedMs: number
}

export interface QueueTick {
  readonly state: QueueState
  readonly admit: readonly number[]
  readonly removed: readonly number[]
  readonly positions: ReadonlyMap<number, WaitingPosition>
}

function sourcesOf(players: readonly WaitingPlayer[]): readonly number[] {
  return players.map((player) => player.source)
}

function positionsOf(remaining: readonly WaitingPlayer[], now: number): ReadonlyMap<number, WaitingPosition> {
  return new Map(remaining.map((player, index) => [player.source, { position: index + 1, total: remaining.length, waitedMs: now - player.joinedAt }]))
}

export function tick(state: QueueState, room: Room, stillConnecting: (source: number) => boolean, now: number, reconnectGraceMs: number): QueueTick {
  const connecting = state.waiting.map((player) => ({ player, connecting: stillConnecting(player.source) }))
  const present = connecting.filter((entry) => entry.connecting).map((entry) => entry.player)
  const departed = connecting.filter((entry) => !entry.connecting).map((entry) => entry.player)
  const freePlaces = Math.max(0, room.capacity - room.occupied)
  const admitted = present.slice(0, freePlaces)
  const remaining = present.slice(freePlaces)
  const stillHeld = keepEntries(state.admitting, (admittedAt) => isAdmissionHeld(admittedAt, now))
  const admitting: ReadonlyMap<number, number> = new Map([...stillHeld, ...admitted.map((player) => [player.source, now] as const)])
  const recentlyLeft = keepEntries(state.recentlyLeft, (leftAt) => isWithinReconnectGrace(leftAt, now, reconnectGraceMs))
  return {
    state: { waiting: remaining, admitting, recentlyLeft },
    admit: sourcesOf(admitted),
    removed: sourcesOf(departed),
    positions: positionsOf(remaining, now),
  }
}

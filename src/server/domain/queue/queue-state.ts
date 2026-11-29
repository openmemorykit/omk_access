export interface WaitingPlayer {
  readonly source: number
  readonly identifier: string | null
  readonly playerName: string
  readonly weight: number
  readonly levelName: string | null
  readonly joinedAt: number
  readonly returning: boolean
}

export interface QueueState {
  readonly waiting: readonly WaitingPlayer[]
  readonly admitting: ReadonlyMap<number, number>
  readonly recentlyLeft: ReadonlyMap<string, number>
}

export interface Room {
  readonly capacity: number
  readonly occupied: number
}

export const EMPTY_QUEUE_STATE: QueueState = { waiting: [], admitting: new Map(), recentlyLeft: new Map() }

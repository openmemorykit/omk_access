import { PAGE_SIZE, type WaitingView } from '../../../shared'
import type { WaitingPlayer } from './queue-state'

export interface QueuePage {
  readonly page: number
  readonly pageCount: number
  readonly total: number
  readonly waiting: readonly WaitingView[]
}

export function queuePageOf(waiting: readonly WaitingPlayer[], page: number, now: number): QueuePage {
  const pageCount = Math.max(1, Math.ceil(waiting.length / PAGE_SIZE))
  const shownPage = Math.min(Math.max(1, page), pageCount)
  const start = (shownPage - 1) * PAGE_SIZE
  const shown = waiting.slice(start, start + PAGE_SIZE).map((player, index) => ({
    position: start + index + 1,
    playerName: player.playerName,
    levelName: player.levelName,
    waitedMs: now - player.joinedAt,
  }))
  return { page: shownPage, pageCount, total: waiting.length, waiting: shown }
}

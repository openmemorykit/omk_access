import type { RefusalView } from '../../shared/access-types'
import { RECENT_REFUSAL_TTL_MS, RECENT_REFUSALS_MAX } from '../../shared/limits'
import { truncatedPlayerName } from './player-name'

export class RecentRefusals {
  private refusals: readonly RefusalView[] = []

  record(identifier: string, playerName: string, now: number): void {
    const refusal: RefusalView = { identifier, playerName: truncatedPlayerName(playerName), refusedAt: now }
    const others = this.list(now).filter((kept) => kept.identifier !== identifier)
    this.refusals = [refusal, ...others].slice(0, RECENT_REFUSALS_MAX)
  }

  list(now: number): readonly RefusalView[] {
    return this.refusals.filter((refusal) => now - refusal.refusedAt < RECENT_REFUSAL_TTL_MS)
  }
}

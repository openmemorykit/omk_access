import { QUEUE_MAX } from '../../shared/limits'
import type { Clock, ConnectingGroupLevels } from './ports'

const TTL_MINUTES = 15
const MILLISECONDS_PER_MINUTE = 60_000
export const CONNECTING_GROUP_TTL_MS = TTL_MINUTES * MILLISECONDS_PER_MINUTE

interface RememberedLevel {
  readonly level: string
  readonly lastReadAt: number
}

export class ConnectingGroups implements ConnectingGroupLevels {
  private readonly levels = new Map<number, RememberedLevel>()

  constructor(private readonly clock: Clock) {}

  remember(source: number, level: string): void {
    const now = this.clock.now()
    this.forgetExpired(now)
    this.levels.delete(source)
    if (this.levels.size >= QUEUE_MAX) this.forgetOldest()
    this.levels.set(source, { level, lastReadAt: now })
  }

  keepLevelWhileQueued(source: number): string | null {
    const remembered = this.levels.get(source)
    if (remembered === undefined) return null
    const now = this.clock.now()
    if (this.isExpired(remembered, now)) {
      this.levels.delete(source)
      return null
    }
    this.levels.delete(source)
    this.levels.set(source, { level: remembered.level, lastReadAt: now })
    return remembered.level
  }

  forget(source: number): void {
    this.levels.delete(source)
  }

  size(): number {
    return this.levels.size
  }

  private isExpired(remembered: RememberedLevel, now: number): boolean {
    return now - remembered.lastReadAt >= CONNECTING_GROUP_TTL_MS
  }

  private forgetExpired(now: number): void {
    for (const [source, remembered] of this.levels) if (this.isExpired(remembered, now)) this.levels.delete(source)
  }

  private forgetOldest(): void {
    const oldest = this.levels.keys().next()
    if (oldest.done !== true) this.levels.delete(oldest.value)
  }
}

import { QUEUE_MAX } from '../../shared/limits'
import type { Clock, ConnectingGroupLevels } from './ports'

const TTL_MINUTES = 15
const MILLISECONDS_PER_MINUTE = 60_000
export const CONNECTING_GROUP_TTL_MS = TTL_MINUTES * MILLISECONDS_PER_MINUTE

export const LevelOrigin = {
  Group: 'group',
  Discord: 'discord',
} as const
export type LevelOrigin = (typeof LevelOrigin)[keyof typeof LevelOrigin]

interface RememberedLevels {
  readonly levels: ReadonlyMap<LevelOrigin, string>
  readonly lastReadAt: number
}

const NO_LEVELS: ReadonlyMap<LevelOrigin, string> = new Map()

export class ConnectingGroups implements ConnectingGroupLevels {
  private readonly remembered = new Map<number, RememberedLevels>()

  constructor(private readonly clock: Clock) {}

  remember(source: number, origin: LevelOrigin, level: string): void {
    const now = this.clock.now()
    this.forgetExpired(now)
    const previous = this.remembered.get(source)?.levels ?? NO_LEVELS
    this.remembered.delete(source)
    if (this.remembered.size >= QUEUE_MAX) this.forgetOldest()
    this.remembered.set(source, { levels: new Map([...previous, [origin, level]]), lastReadAt: now })
  }

  keepLevelsWhileQueued(source: number): readonly string[] {
    const entry = this.remembered.get(source)
    if (entry === undefined) return []
    const now = this.clock.now()
    this.remembered.delete(source)
    if (this.isExpired(entry, now)) return []
    this.remembered.set(source, { levels: entry.levels, lastReadAt: now })
    return [...entry.levels.values()]
  }

  forget(source: number): void {
    this.remembered.delete(source)
  }

  private isExpired(entry: RememberedLevels, now: number): boolean {
    return now - entry.lastReadAt >= CONNECTING_GROUP_TTL_MS
  }

  private forgetExpired(now: number): void {
    for (const [source, entry] of this.remembered) if (this.isExpired(entry, now)) this.remembered.delete(source)
  }

  private forgetOldest(): void {
    const oldest = this.remembered.keys().next()
    if (oldest.done !== true) this.remembered.delete(oldest.value)
  }
}

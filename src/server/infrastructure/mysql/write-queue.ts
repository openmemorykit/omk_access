import { KVP_KEYS_MAX } from '@openmemorykit/core/shared'
import { SqlCallTimeout, type AccessLog, type SqlClient, type Timer } from '../../application/ports'
import { MYSQL_CALL_TIMEOUT_MS } from '../oxmysql-client'
import { statementOf } from './mysql-statements'
import type { WriteJournal } from './write-journal'
import type { WriteOperation } from './write-operation'

export const WRITE_RETRY_FIRST_MS = 1000
export const WRITE_RETRY_MAX_MS = 60_000
const RETRY_GROWTH = 2
const ORPHAN_KEYS_ROOM_DIVISOR = 2
export const PENDING_WRITES_MAX = KVP_KEYS_MAX / ORPHAN_KEYS_ROOM_DIVISOR
export const JOURNAL_FULL_ERROR = 'too many writes wait for the database'

export interface WriteQueueParts {
  readonly sql: SqlClient
  readonly journal: WriteJournal
  readonly timer: Timer
  readonly log: AccessLog
}

export interface WriteQueue {
  write(operation: WriteOperation): void
  size(): number
}

interface QueuedWrite {
  readonly journalKey: string
  readonly operation: WriteOperation
}

class OrderedWrites {
  private readonly waiting: QueuedWrite[] = []
  private headUnsettled = false
  private retryDelay = WRITE_RETRY_FIRST_MS

  constructor(private readonly parts: WriteQueueParts) {}

  size(): number {
    return this.waiting.length
  }

  push(write: QueuedWrite): void {
    this.waiting.push(write)
    this.sendHead()
  }

  private sendHead(): void {
    const head = this.waiting[0]
    if (this.headUnsettled || head === undefined) return
    this.headUnsettled = true
    void this.parts.sql.execute(statementOf(head.operation)).then(() => { this.confirmed(head) }, (error: unknown) => { this.failed(head, error) })
  }

  // The head leaves the queue only once its journal key is gone: a key left behind would be replayed after newer writes (t10 M2).
  private confirmed(head: QueuedWrite): void {
    if (this.waiting[0] !== head) return
    try {
      this.parts.journal.remove(head.journalKey)
    } catch (error) {
      this.retryRemovalLater(head, error)
      return
    }
    this.waiting.shift()
    this.retryDelay = WRITE_RETRY_FIRST_MS
    this.headUnsettled = false
    this.sendHead()
  }

  private failed(head: QueuedWrite, error: unknown): void {
    if (!(error instanceof SqlCallTimeout)) return this.retryLater(error)
    this.parts.log.storageSlow(MYSQL_CALL_TIMEOUT_MS)
    void error.lateOutcome.then((late) => {
      if (late.ok) this.confirmed(head)
      else this.retryLater(late.error)
    })
  }

  private retryLater(error: unknown): void {
    const delay = this.nextRetryDelay()
    this.parts.log.storageRetry(error, delay)
    this.parts.timer.after(delay, () => {
      this.headUnsettled = false
      this.sendHead()
    })
  }

  private retryRemovalLater(head: QueuedWrite, error: unknown): void {
    this.parts.log.storageFailure(error)
    this.parts.timer.after(this.nextRetryDelay(), () => { this.confirmed(head) })
  }

  private nextRetryDelay(): number {
    const delay = this.retryDelay
    this.retryDelay = Math.min(delay * RETRY_GROWTH, WRITE_RETRY_MAX_MS)
    return delay
  }
}

export function createWriteQueue(parts: WriteQueueParts): WriteQueue {
  const writes = new OrderedWrites(parts)
  return {
    write(operation) {
      if (writes.size() >= PENDING_WRITES_MAX) throw new Error(JOURNAL_FULL_ERROR)
      const journalKey = parts.journal.append(operation)
      writes.push({ journalKey, operation })
    },
    size: () => writes.size(),
  }
}

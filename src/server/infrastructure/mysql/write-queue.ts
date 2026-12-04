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

  private confirmed(head: QueuedWrite): void {
    this.waiting.shift()
    this.retryDelay = WRITE_RETRY_FIRST_MS
    this.forget(head)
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
    const delay = this.retryDelay
    this.retryDelay = Math.min(delay * RETRY_GROWTH, WRITE_RETRY_MAX_MS)
    this.parts.log.storageRetry(error, delay)
    this.parts.timer.after(delay, () => {
      this.headUnsettled = false
      this.sendHead()
    })
  }

  private forget(write: QueuedWrite): void {
    try {
      this.parts.journal.remove(write.journalKey)
    } catch (error) {
      this.parts.log.storageFailure(error)
    }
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

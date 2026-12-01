import { EMPTY_QUEUE_STATE, type QueueState } from '../../domain/queue/queue-state'
import { closeExpiredLines, noteLine, NO_REPEATED_LINES, type Repeated, type RepeatedLines } from '../../domain/repeated-lines'
import { withdraw } from '../../domain/queue/withdraw'
import type { QueueLog, QueuePorts, WaitingDeferral } from './ports'

const FULL_LINE = null

function logRepeatedFull(log: QueueLog, closed: readonly Repeated[]): void {
  closed.forEach((repeated) => { log.repeatedFull(repeated.count) })
}

export class QueueMemory {
  private enabledNow = false
  private stateNow: QueueState = EMPTY_QUEUE_STATE
  private readonly deferrals = new Map<number, WaitingDeferral>()
  private fullLines: RepeatedLines = NO_REPEATED_LINES

  get enabled(): boolean {
    return this.enabledNow
  }

  get state(): QueueState {
    return this.stateNow
  }

  switchTo(enabled: boolean): void {
    this.enabledNow = enabled
  }

  replaceState(next: QueueState): void {
    this.stateNow = next
  }

  holdDeferral(source: number, deferral: WaitingDeferral): void {
    this.deferrals.set(source, deferral)
  }

  heldDeferral(source: number): WaitingDeferral | undefined {
    return this.deferrals.get(source)
  }

  takeDeferral(source: number): WaitingDeferral | undefined {
    const deferral = this.deferrals.get(source)
    this.deferrals.delete(source)
    return deferral
  }

  forgetSource(source: number): void {
    this.deferrals.delete(source)
    this.stateNow = withdraw(this.stateNow, source)
  }

  firstFullLineOfTheMinute(now: number, log: QueueLog): boolean {
    const note = noteLine(this.fullLines, FULL_LINE, now)
    this.fullLines = note.lines
    logRepeatedFull(log, note.closed)
    return note.print
  }

  closeFullLines(now: number, log: QueueLog): void {
    const closing = closeExpiredLines(this.fullLines, now)
    this.fullLines = closing.lines
    logRepeatedFull(log, closing.closed)
  }

  emptyAndTakeDeferrals(): readonly WaitingDeferral[] {
    const held = [...this.deferrals.values()]
    this.deferrals.clear()
    this.stateNow = EMPTY_QUEUE_STATE
    return held
  }
}

export interface QueueContext {
  readonly ports: QueuePorts
  readonly memory: QueueMemory
}

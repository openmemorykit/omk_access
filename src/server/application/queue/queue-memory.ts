import { EMPTY_QUEUE_STATE, type QueueState } from '../../domain/queue/queue-state'
import { withdraw } from '../../domain/queue/withdraw'
import type { QueuePorts, WaitingDeferral } from './ports'

export class QueueMemory {
  private enabledNow = false
  private stateNow: QueueState = EMPTY_QUEUE_STATE
  private readonly deferrals = new Map<number, WaitingDeferral>()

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

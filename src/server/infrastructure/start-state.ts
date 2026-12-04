import type { ValueOf } from '@openmemorykit/core/shared'

export const StartState = {
  Open: 'open',
  Refused: 'refused',
  PendingOnEmptyTables: 'pendingOnEmptyTables',
  PendingUnreadable: 'pendingUnreadable',
} as const
export type StartState = ValueOf<typeof StartState>

export interface StartStateHolder {
  readonly startState: StartState
}

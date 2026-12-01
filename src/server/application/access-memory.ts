import type { ValueOf } from '@openmemorykit/core/shared'
import type { RefusalView } from '../../shared/access-types'
import type { AdmissionDecision } from '../domain/admission-decision'
import { StateKind, type LoadedState, type StoredState } from '../domain/player-record'
import { RecentRefusals } from '../domain/recent-refusals'
import { NO_REPEATED_LINES, type RepeatedLines } from '../domain/repeated-lines'
import type { AccessPorts } from './ports'

export const LAST_DECISIONS_MAX = 5

export const DecisionLines = { Refused: 'refused', Unavailable: 'unavailable' } as const
export type DecisionLines = ValueOf<typeof DecisionLines>

export class AccessMemory {
  private readonly refusals = new RecentRefusals()
  private repeatedLines: Readonly<Record<DecisionLines, RepeatedLines>> = {
    [DecisionLines.Refused]: NO_REPEATED_LINES,
    [DecisionLines.Unavailable]: NO_REPEATED_LINES,
  }
  private decisions: readonly AdmissionDecision[] = []

  constructor(private state: StoredState) {}

  current(): StoredState {
    return this.state
  }

  loaded(): LoadedState | null {
    return this.state.kind === StateKind.Loaded ? this.state : null
  }

  replaceState(state: LoadedState): void {
    this.state = state
  }

  linesOf(kind: DecisionLines): RepeatedLines {
    return this.repeatedLines[kind]
  }

  replaceLinesOf(kind: DecisionLines, lines: RepeatedLines): void {
    this.repeatedLines = { ...this.repeatedLines, [kind]: lines }
  }

  recordRefusal(shownIdentifier: string, playerName: string, now: number): void {
    this.refusals.record(shownIdentifier, playerName, now)
  }

  recentRefusals(now: number): readonly RefusalView[] {
    return this.refusals.list(now)
  }

  lastDecisions(): readonly AdmissionDecision[] {
    return this.decisions
  }

  rememberDecision(decision: AdmissionDecision): void {
    this.decisions = [decision, ...this.decisions].slice(0, LAST_DECISIONS_MAX)
  }
}

export interface AccessContext {
  readonly ports: AccessPorts
  readonly memory: AccessMemory
}

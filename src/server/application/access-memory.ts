import type { AdmissionDecision } from '../domain/admission-decision'
import { StateKind, type LoadedState, type StoredState } from '../domain/player-record'
import { RecentRefusals } from '../domain/recent-refusals'
import { NO_REFUSAL_LINES, type RefusalLines } from '../domain/refusal-lines'
import type { AccessPorts } from './ports'

export const LAST_DECISIONS_MAX = 5

export class AccessMemory {
  readonly refusals = new RecentRefusals()
  private refusalLines: RefusalLines = NO_REFUSAL_LINES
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

  lines(): RefusalLines {
    return this.refusalLines
  }

  replaceLines(lines: RefusalLines): void {
    this.refusalLines = lines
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

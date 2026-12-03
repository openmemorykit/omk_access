import type { PriorityLevel, QueueView } from '../../../shared'
import type { AdmissionDecision } from '../../domain/admission-decision'
import type { QueueJoin } from '../../domain/queue/join'
import type { Clock, Translate } from '../ports'

export interface ServerCapacity {
  maxClients(): number
  presentPlayers(): number
  stillConnecting(source: number): boolean
}

export interface WaitingCardLink {
  readonly label: string
  readonly url: string
}

export interface WaitingCard {
  readonly title: string
  readonly rank: string
  readonly ofTotal: string
  readonly place: number
  readonly total: number
  readonly levelLabel: string
  readonly level: string
  readonly waitedLabel: string
  readonly waited: string
  readonly extra: string
  readonly link: WaitingCardLink | null
}

export interface WaitingMessage {
  readonly text: string
  readonly card: WaitingCard | null
}

export interface WaitingDeferral {
  show(message: WaitingMessage): void
  done(refusal?: string): void
}

export interface Ticker {
  every(milliseconds: number, task: () => void): void
}

export interface QueueConfig {
  slots(): number | null
  extraMessage(): string
  reconnectGraceMs(): number
  levels(): readonly PriorityLevel[]
  cardEnabled(): boolean
  cardLink(): string | null
  cardLinkLabel(): string | null
}

export interface AdmissionRecheck {
  recheck(source: number): AdmissionDecision
  refusalText(decision: AdmissionDecision): string
}

export interface QueueLog {
  waiting(playerName: string, position: number, total: number, returning: boolean): void
  admitted(playerName: string, waitedMs: number): void
  full(playerName: string): void
  repeatedFull(count: number): void
  restarted(count: number): void
  replaced(playerName: string): void
  refusedAtAdmission(playerName: string): void
}

export interface QueueStatus {
  readonly enabled: boolean
  readonly capacity: number
  readonly occupied: number
  readonly waiting: number
  readonly admitting: number
  readonly levels: readonly PriorityLevel[]
}

export interface QueueEntrant {
  readonly identifier: string | null
  readonly playerName: string
  readonly priorities: readonly string[]
}

export interface WaitingPriorities {
  prioritiesOf(source: number): readonly string[]
}

export interface QueuePorts {
  readonly capacity: ServerCapacity
  readonly clock: Clock
  readonly ticker: Ticker
  readonly config: QueueConfig
  readonly recheck: AdmissionRecheck
  readonly log: QueueLog
  readonly translate: Translate
  readonly priorities: WaitingPriorities
}

export interface QueueService {
  join(source: number, entrant: QueueEntrant, deferral: WaitingDeferral): QueueJoin
  onTick(): void
  playerJoined(temporarySource: number): void
  playerLeft(identifier: string | null): void
  withdraw(source: number): void
  setEnabled(enabled: boolean): void
  stop(): void
  view(page: number): QueueView
  status(): QueueStatus
}

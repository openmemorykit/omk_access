import type { Clock, Translate } from '../../src/server/application/ports'
import type {
  AdmissionRecheck, QueueConfig, QueueEntrant, QueueLog, ServerCapacity, Ticker, WaitingCard, WaitingDeferral, WaitingMessage, WaitingPriorities,
} from '../../src/server/application/queue/ports'
import { createQueueService } from '../../src/server/application/queue/create-queue-service'
import { AdmissionKind, type AdmissionDecision } from '../../src/server/domain/admission-decision'
import type { WaitingPlayer } from '../../src/server/domain/queue/queue-state'
import type { MessageKey, PriorityLevel } from '../../src/shared'
import { LICENSE_IDENTIFIER } from './shared-fixtures'

export const START_MS = 1_764_000_000_000

export function aWaitingPlayer(overrides: Partial<WaitingPlayer> = {}): WaitingPlayer {
  return { source: 1, identifier: null, playerName: 'Alex', weight: 0, levelName: null, joinedAt: START_MS, returning: false, ...overrides }
}

export function identifierOf(index: number): string {
  return `license:${index.toString(16).padStart(40, 'a')}`
}

export class ManualClock implements Clock {
  private current = START_MS

  now(): number {
    return this.current
  }

  advance(milliseconds: number): void {
    this.current += milliseconds
  }
}

export interface TranslatedText {
  readonly key: MessageKey
  readonly params: Record<string, string | number>
}

export const echoTranslate: Translate = (key, params = {}) => JSON.stringify({ key, params })

export function decodeText(text: string | undefined): TranslatedText {
  return JSON.parse(text ?? '{}') as TranslatedText
}

export const DeferralCallKind = { Show: 'show', Done: 'done' } as const

export interface DeferralCall {
  readonly kind: typeof DeferralCallKind[keyof typeof DeferralCallKind]
  readonly text: string | undefined
  readonly card?: WaitingCard | null
  readonly argumentCount: number
}

export class FakeDeferral implements WaitingDeferral {
  readonly calls: DeferralCall[] = []
  failing = false
  failingShows = false

  show(message: WaitingMessage): void {
    this.record({ kind: DeferralCallKind.Show, text: message.text, card: message.card, argumentCount: 1 })
    if (this.failingShows) throw new Error('show refused')
  }

  done(...refusal: [string?]): void {
    this.record({ kind: DeferralCallKind.Done, text: refusal[0], argumentCount: refusal.length })
  }

  shows(): readonly DeferralCall[] {
    return this.calls.filter((call) => call.kind === DeferralCallKind.Show)
  }

  dones(): readonly DeferralCall[] {
    return this.calls.filter((call) => call.kind === DeferralCallKind.Done)
  }

  private record(call: DeferralCall): void {
    this.calls.push(call)
    if (this.failing) throw new Error('connection closed')
  }
}

export class FakeServerCapacity implements ServerCapacity {
  maxClientsValue = 48
  presentPlayersValue = 0
  readonly departed = new Set<number>()

  maxClients(): number {
    return this.maxClientsValue
  }

  presentPlayers(): number {
    return this.presentPlayersValue
  }

  fill(places: number): void {
    this.maxClientsValue = places
    this.presentPlayersValue = places
  }

  stillConnecting(source: number): boolean {
    return !this.departed.has(source)
  }
}

export class FakeTicker implements Ticker {
  intervalMs: number | null = null
  private task: (() => void) | null = null

  every(milliseconds: number, task: () => void): void {
    this.intervalMs = milliseconds
    this.task = task
  }

  fire(): void {
    this.task?.()
  }
}

export class FakeQueueConfig implements QueueConfig {
  slotsValue: number | null = null
  extra = ''
  graceMs = 3 * 60 * 1000
  cardOn = true
  link: string | null = null
  linkLabel: string | null = null
  levelsValue: readonly PriorityLevel[] = [
    { name: 'staff', weight: 100 },
    { name: 'vip', weight: 50 },
    { name: 'soutien', weight: 20 },
  ]

  slots(): number | null {
    return this.slotsValue
  }

  extraMessage(): string {
    return this.extra
  }

  reconnectGraceMs(): number {
    return this.graceMs
  }

  levels(): readonly PriorityLevel[] {
    return this.levelsValue
  }

  cardEnabled(): boolean {
    return this.cardOn
  }

  cardLink(): string | null {
    return this.link
  }

  cardLinkLabel(): string | null {
    return this.linkLabel
  }
}

export type LogLine = readonly [string, ...unknown[]]

export class FakeQueueLog implements QueueLog {
  readonly lines: LogLine[] = []

  waiting(playerName: string, position: number, total: number, returning: boolean): void {
    this.lines.push(['waiting', playerName, position, total, returning])
  }

  admitted(playerName: string, waitedMs: number): void {
    this.lines.push(['admitted', playerName, waitedMs])
  }

  full(playerName: string): void {
    this.lines.push(['full', playerName])
  }

  repeatedFull(count: number): void {
    this.lines.push(['repeatedFull', count])
  }

  restarted(count: number): void {
    this.lines.push(['restarted', count])
  }

  replaced(playerName: string): void {
    this.lines.push(['replaced', playerName])
  }

  refusedAtAdmission(playerName: string): void {
    this.lines.push(['refusedAtAdmission', playerName])
  }
}

export class FakeAdmissionRecheck implements AdmissionRecheck {
  readonly decisions = new Map<number, AdmissionDecision>()
  readonly checked: number[] = []
  failing = false
  refusalFailing = false

  recheck(source: number): AdmissionDecision {
    this.checked.push(source)
    if (this.failing) throw new Error('identity unreadable')
    return this.decisions.get(source) ?? { kind: AdmissionKind.Admitted, matched: LICENSE_IDENTIFIER }
  }

  refusalText(decision: AdmissionDecision): string {
    if (this.refusalFailing) throw new Error('translation missing')
    return `refusal:${decision.kind}`
  }
}

export class FakeWaitingPriorities implements WaitingPriorities {
  readonly bySource = new Map<number, readonly string[]>()
  readonly failingSources = new Set<number>()

  prioritiesOf(source: number): readonly string[] {
    if (this.failingSources.has(source)) throw new Error('identity unreadable')
    return this.bySource.get(source) ?? []
  }
}

export interface QueueHarness {
  readonly service: ReturnType<typeof createQueueService>
  readonly clock: ManualClock
  readonly capacity: FakeServerCapacity
  readonly config: FakeQueueConfig
  readonly ticker: FakeTicker
  readonly log: FakeQueueLog
  readonly recheck: FakeAdmissionRecheck
  readonly priorities: FakeWaitingPriorities
  readonly failingTexts: Set<MessageKey>
}

export function createQueueHarness(): QueueHarness {
  const clock = new ManualClock()
  const capacity = new FakeServerCapacity()
  const config = new FakeQueueConfig()
  const ticker = new FakeTicker()
  const log = new FakeQueueLog()
  const recheck = new FakeAdmissionRecheck()
  const priorities = new FakeWaitingPriorities()
  const failingTexts = new Set<MessageKey>()
  const translate: Translate = (key, params) => {
    if (failingTexts.has(key)) throw new Error(`text ${key} missing`)
    return echoTranslate(key, params)
  }
  const service = createQueueService({ capacity, clock, ticker, config, recheck, log, translate, priorities })
  return { service, clock, capacity, config, ticker, log, recheck, priorities, failingTexts }
}

export interface JoinedPlayer {
  readonly deferral: FakeDeferral
  readonly result: ReturnType<QueueHarness['service']['join']>
}

export function joinAs(harness: QueueHarness, source: number, entrant: Partial<QueueEntrant> = {}): JoinedPlayer {
  const deferral = new FakeDeferral()
  const joining: QueueEntrant = { identifier: null, playerName: `Player${source}`, priorities: [], ...entrant }
  harness.priorities.bySource.set(source, joining.priorities)
  const result = harness.service.join(source, joining, deferral)
  return { deferral, result }
}

export function serverFull({ capacity }: QueueHarness, places = 1): void {
  capacity.fill(places)
}

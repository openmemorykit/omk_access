import { installNatives, type NativeRecorder } from '@openmemorykit/core/testing'
import { vi } from 'vitest'
import type { AccessService } from '../../src/server/application/access-service'
import type { RemovedEntry } from '../../src/server/application/remove-entry'
import type { Actor, StatusView, Translate } from '../../src/server/application/ports'
import type { QueueEntrant, QueueService, QueueStatus, WaitingDeferral } from '../../src/server/application/queue/ports'
import type { QueueProfile } from '../../src/server/application/queue-profile'
import { AdmissionKind, type AdmissionDecision } from '../../src/server/domain/admission-decision'
import { QueueJoinKind, type QueueJoin } from '../../src/server/domain/queue/join'
import { fail, succeed, type Result } from '../../src/server/domain/results'
import type { ConnectionDeferrals } from '../../src/server/infrastructure/one-shot-deferral'
import type { EntryError, RecordView, ListPageData, MessageKey, PriorityLevel, PriorityPageData, QueueView, RefusalView } from '../../src/shared'

export interface TranslatedText {
  readonly key: MessageKey
  readonly params: Record<string, string | number>
}

export const echoTranslate: Translate = (key, params = {}) => JSON.stringify({ key, params })

export function decodeText(text: string | undefined): TranslatedText {
  return JSON.parse(text ?? '{}') as TranslatedText
}

export const refusalTextOf = (decision: AdmissionDecision): string => `refusal ${JSON.stringify(decision)}`

export const FivemCallKind = { Defer: 'defer', Update: 'update', Card: 'card', Done: 'done' } as const

export interface FivemCall {
  readonly kind: typeof FivemCallKind[keyof typeof FivemCallKind]
  readonly args: readonly unknown[]
}

export class FakeFivemDeferrals implements ConnectionDeferrals {
  readonly calls: FivemCall[] = []
  failingCards = false

  defer(): void {
    this.calls.push({ kind: FivemCallKind.Defer, args: [] })
  }

  update(...args: [string]): void {
    this.calls.push({ kind: FivemCallKind.Update, args })
  }

  presentCard(...args: [string]): void {
    this.calls.push({ kind: FivemCallKind.Card, args })
    if (this.failingCards) throw new Error('cards are not supported')
  }

  done(...args: [string?]): void {
    this.calls.push({ kind: FivemCallKind.Done, args })
  }

  dones(): readonly FivemCall[] {
    return this.calls.filter((call) => call.kind === FivemCallKind.Done)
  }

  updates(): readonly FivemCall[] {
    return this.calls.filter((call) => call.kind === FivemCallKind.Update)
  }

  cards(): readonly FivemCall[] {
    return this.calls.filter((call) => call.kind === FivemCallKind.Card)
  }
}

export interface Joined {
  readonly source: number
  readonly entrant: QueueEntrant
}

export class FakeQueue implements QueueService {
  readonly joined: Joined[] = []
  readonly withdrawn: number[] = []
  readonly playersJoined: number[] = []
  readonly playersLeft: (string | null)[] = []
  readonly viewedPages: number[] = []
  stopped = 0
  onJoin: (deferral: WaitingDeferral) => QueueJoin = (deferral) => {
    deferral.done()
    return { kind: QueueJoinKind.Enter }
  }

  join(source: number, entrant: QueueEntrant, deferral: WaitingDeferral): QueueJoin {
    this.joined.push({ source, entrant })
    return this.onJoin(deferral)
  }

  onTick(): void {
    return undefined
  }

  playerJoined(temporarySource: number): void {
    this.playersJoined.push(temporarySource)
  }

  playerLeft(identifier: string | null): void {
    this.playersLeft.push(identifier)
  }

  withdraw(source: number): void {
    this.withdrawn.push(source)
  }

  setEnabled(): void {
    return undefined
  }

  stop(): void {
    this.stopped += 1
  }

  view(page: number): QueueView {
    this.viewedPages.push(page)
    return { enabled: true, capacity: 48, occupied: 47, page, pageCount: 1, total: 0, waiting: [] }
  }

  status(): QueueStatus {
    return { enabled: true, capacity: 48, occupied: 0, waiting: 0, admitting: 0, levels: [] }
  }
}

export interface AccessCall {
  readonly method: keyof AccessService
  readonly args: readonly unknown[]
}

const EMPTY_LIST: ListPageData = { whitelistEnabled: true, page: 1, pageCount: 1, total: 0, entries: [] }
const EMPTY_PRIORITIES: PriorityPageData = { page: 1, pageCount: 1, total: 0, entries: [] }

export function aRecordView(identifier: string): RecordView {
  return { identifier, label: 'Alex', addedAt: 1_764_000_000_000, online: false, allowed: true, priority: null }
}

export class FakeAccess implements AccessService {
  readonly calls: AccessCall[] = []
  decide: (source: number) => AdmissionDecision = () => ({ kind: AdmissionKind.Open })
  profile: QueueProfile = { identifier: null, priorities: [] }
  currentLevels: readonly PriorityLevel[] = []
  failure: EntryError | null = null

  checkConnection(source: number, playerName: string): AdmissionDecision {
    this.record('checkConnection', source, playerName)
    return this.decide(source)
  }

  addEntry(actor: Actor, identifier: string, label: string): Result<RecordView, EntryError> {
    this.record('addEntry', actor, identifier, label)
    return this.failure === null ? succeed(aRecordView(identifier)) : fail(this.failure)
  }

  removeEntry(actor: Actor, identifier: string): Result<RemovedEntry, never> {
    this.record('removeEntry', actor, identifier)
    return succeed({ identifier, record: null })
  }

  removeRecord(actor: Actor, identifier: string): Result<void, never> {
    this.record('removeRecord', actor, identifier)
    return succeed(undefined)
  }

  listPage(page: number): Result<ListPageData, typeof EntryError.Unavailable> {
    this.record('listPage', page)
    return succeed({ ...EMPTY_LIST, page })
  }

  setWhitelistEnabled(actor: Actor, enabled: boolean): Result<void, never> {
    this.record('setWhitelistEnabled', actor, enabled)
    return succeed(undefined)
  }

  recentRefusals(): readonly RefusalView[] {
    this.record('recentRefusals')
    return []
  }

  priorityPage(page: number): PriorityPageData {
    this.record('priorityPage', page)
    return { ...EMPTY_PRIORITIES, page }
  }

  setPriority(actor: Actor, identifier: string, priority: string | null, label?: string): Result<RecordView | null, EntryError> {
    this.record('setPriority', actor, identifier, priority, label)
    return succeed({ ...aRecordView(identifier), priority })
  }

  setQueueEnabled(actor: Actor, enabled: boolean): Result<void, never> {
    this.record('setQueueEnabled', actor, enabled)
    return succeed(undefined)
  }

  queueProfile(source: number): QueueProfile {
    this.record('queueProfile', source)
    return this.profile
  }

  levels(): readonly PriorityLevel[] {
    return this.currentLevels
  }

  status(): StatusView {
    throw new Error('status is not used by the network layer')
  }

  callsOf(method: keyof AccessService): readonly (readonly unknown[])[] {
    return this.calls.filter((call) => call.method === method).map((call) => call.args)
  }

  private record(method: keyof AccessService, ...args: readonly unknown[]): void {
    this.calls.push({ method, args })
  }
}

type Handler = (...args: never[]) => unknown

export interface FivemEvents {
  readonly natives: NativeRecorder
  readonly handlers: Map<string, Handler[]>
  readonly aces: Map<number, Set<string>>
  invoker: unknown
  emit(name: string, ...args: readonly unknown[]): void
  restore(): void
}

export const OWN_RESOURCE = 'omk_access'

export type NativeOverrides = Readonly<Record<string, (...args: never[]) => unknown>>

export function installFivemEvents(overrides: NativeOverrides = {}): FivemEvents {
  const handlers = new Map<string, Handler[]>()
  const aces = new Map<number, Set<string>>()
  let invoker: unknown = null
  const natives = installNatives({
    on: (name: string, handler: Handler) => handlers.set(name, [...(handlers.get(name) ?? []), handler]),
    GetCurrentResourceName: () => OWN_RESOURCE,
    GetInvokingResource: () => invoker,
    IsPlayerAceAllowed: (target: string, ace: string) => aces.get(Number(target))?.has(ace) ?? false,
    CancelEvent: () => undefined,
    ...overrides,
  })
  return {
    natives,
    handlers,
    aces,
    get invoker(): unknown {
      return invoker
    },
    set invoker(value: unknown) {
      invoker = value
    },
    emit(name, ...args) {
      for (const handler of handlers.get(name) ?? []) (handler as (...received: readonly unknown[]) => unknown)(...args)
    },
    restore() {
      natives.restore()
      vi.unstubAllGlobals()
    },
  }
}

export function setEventSource(source: unknown): void {
  vi.stubGlobal('source', source)
}

export function nextTurn(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}

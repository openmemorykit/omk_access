import {
  ActorKind,
  type AccessConfig,
  type AccessControl,
  type AccessLog,
  type AccessPorts,
  type AccessRepository,
  type Actor,
  type Clock,
  type ConnectingGroupLevels,
  type EntryChange,
  type PlayerIdentity,
  type QueueSwitch,
  type StoredRecords,
  type WriteBacklog,
  type PendingJournalView,
} from '../../src/server/application/ports'
import type { AdmissionDecision } from '../../src/server/domain/admission-decision'
import type { AccessSettings, PlayerRecord } from '../../src/server/domain/player-record'
import { AcceptedKind, type PriorityLevel } from '../../src/shared'

export const LICENSE_IDENTIFIER = `license:${'ab12'.repeat(10)}`
export const OTHER_LICENSE = `license:${'cd34'.repeat(10)}`
export const THIRD_LICENSE = `license:${'ef56'.repeat(10)}`
export const DISCORD_IDENTIFIER = 'discord:123456789012345678'
export const STEAM_IDENTIFIER = 'steam:110000112345678'
export const START = 1_764_000_000_000
export const PLAYER_SOURCE = 12
export const ADMIN: Actor = { kind: ActorKind.Player, source: 3, name: 'Admin' }
export const CONSOLE: Actor = { kind: ActorKind.Console }
export const LEVELS: readonly PriorityLevel[] = [{ name: 'staff', weight: 100 }, { name: 'vip', weight: 50 }]

export function licenseNumber(index: number): string {
  return `license:${index.toString(16).padStart(40, '0')}`
}

export function recordOf(identifier: string, overrides: Partial<PlayerRecord> = {}): PlayerRecord {
  return { identifier, label: 'Alex', allowed: true, priority: null, addedBy: 'console', addedAt: START, ...overrides }
}

export function recordsOf(count: number, overrides: Partial<PlayerRecord> = {}): PlayerRecord[] {
  return Array.from({ length: count }, (_, index) => recordOf(licenseNumber(index), { addedAt: START + index, ...overrides }))
}

export class ManualClock implements Clock {
  constructor(private current = START) {}
  now(): number {
    return this.current
  }
  advance(milliseconds: number): void {
    this.current += milliseconds
  }
}

export const RepositoryCallKind = { SaveRecord: 'saveRecord', DeleteRecord: 'deleteRecord', SaveSettings: 'saveSettings' } as const

export type RepositoryCall =
  | { kind: typeof RepositoryCallKind.SaveRecord, record: PlayerRecord }
  | { kind: typeof RepositoryCallKind.DeleteRecord, identifier: string }
  | { kind: typeof RepositoryCallKind.SaveSettings, settings: AccessSettings }

export class FakeRepository implements AccessRepository {
  readonly calls: RepositoryCall[] = []
  failWrites = false
  loadFailure: Error | null = null
  constructor(private readonly stored: StoredRecords = { records: [], settings: null }) {}
  load(): StoredRecords {
    if (this.loadFailure !== null) throw this.loadFailure
    return this.stored
  }
  saveRecord(record: PlayerRecord): void {
    this.write({ kind: RepositoryCallKind.SaveRecord, record })
  }
  deleteRecord(identifier: string): void {
    this.write({ kind: RepositoryCallKind.DeleteRecord, identifier })
  }
  saveSettings(settings: AccessSettings): void {
    this.write({ kind: RepositoryCallKind.SaveSettings, settings })
  }
  private write(call: RepositoryCall): void {
    if (this.failWrites) throw new Error('disk full')
    this.calls.push(call)
  }
}

export class FakeIdentity implements PlayerIdentity {
  readonly identifiers = new Map<number, readonly string[]>()
  connected = new Set<string>()
  identifiersOf(source: number): readonly string[] {
    return this.identifiers.get(source) ?? []
  }
  nameOf(source: number): string {
    return `Player ${source}`
  }
  connectedIdentifiers(): ReadonlySet<string> {
    return this.connected
  }
}

export class FakeControl implements AccessControl {
  readonly bypassing = new Set<number>()
  canAdminister(): boolean {
    return true
  }
  canBypass(source: number): boolean {
    return this.bypassing.has(source)
  }
}

export class FakeConfig implements AccessConfig {
  accepted: readonly AcceptedKind[] = [AcceptedKind.License]
  levels: readonly PriorityLevel[] = LEVELS
  acceptedKinds(): readonly AcceptedKind[] {
    return this.accepted
  }
  contactLine(): string {
    return ''
  }
  priorityLevels(): readonly PriorityLevel[] {
    return this.levels
  }
}

export class FakeQueueSwitch implements QueueSwitch {
  readonly applied: boolean[] = []
  apply(enabled: boolean): void {
    this.applied.push(enabled)
  }
}

export class FakeGroupLevels implements ConnectingGroupLevels {
  readonly levels = new Map<number, readonly string[]>()
  keepLevelsWhileQueued(source: number): readonly string[] {
    return this.levels.get(source) ?? []
  }
}

export const LogLineKind = {
  Decision: 'decision',
  RepeatedRefusals: 'repeatedRefusals',
  RepeatedUnavailable: 'repeatedUnavailable',
  Change: 'change',
  StorageFailure: 'storageFailure',
  StorageWait: 'storageWait',
  StorageRetry: 'storageRetry',
  StorageSlow: 'storageSlow',
  StorageCopyNeeded: 'storageCopyNeeded',
  StoragePendingAtStop: 'storagePendingAtStop',
  StorageKeysMaybeCut: 'storageKeysMaybeCut',
  AdminStatusSignalFailed: 'adminStatusSignalFailed',
  ConvarWatchUnavailable: 'convarWatchUnavailable',
  StoragePendingOnEmptyTables: 'storagePendingOnEmptyTables',
  StoragePendingUnreadable: 'storagePendingUnreadable',
} as const

export type LogLine =
  | { kind: typeof LogLineKind.Decision, decision: AdmissionDecision, playerName: string }
  | { kind: typeof LogLineKind.RepeatedRefusals, shownIdentifier: string | null, count: number }
  | { kind: typeof LogLineKind.RepeatedUnavailable, count: number }
  | { kind: typeof LogLineKind.Change, actor: Actor, change: EntryChange }
  | { kind: typeof LogLineKind.StorageFailure, error: unknown }
  | { kind: typeof LogLineKind.StorageCopyNeeded }
  | { kind: typeof LogLineKind.StorageWait, waitMs: number }
  | { kind: typeof LogLineKind.StorageSlow, timeoutMs: number }
  | { kind: typeof LogLineKind.StorageKeysMaybeCut, prefix: string }
  | { kind: typeof LogLineKind.AdminStatusSignalFailed, error: unknown }
  | { kind: typeof LogLineKind.ConvarWatchUnavailable, error: unknown }
  | { kind: typeof LogLineKind.StorageRetry, error: unknown, delayMs: number }
  | { kind: typeof LogLineKind.StoragePendingAtStop, count: number }
  | { kind: typeof LogLineKind.StoragePendingOnEmptyTables, journal: PendingJournalView }
  | { kind: typeof LogLineKind.StoragePendingUnreadable, unreadable: number, readable: number }

export class FakeLog implements AccessLog {
  readonly lines: LogLine[] = []
  decision(decision: AdmissionDecision, playerName: string): void {
    this.lines.push({ kind: LogLineKind.Decision, decision, playerName })
  }
  repeatedRefusals(shownIdentifier: string | null, count: number): void {
    this.lines.push({ kind: LogLineKind.RepeatedRefusals, shownIdentifier, count })
  }
  repeatedUnavailable(count: number): void {
    this.lines.push({ kind: LogLineKind.RepeatedUnavailable, count })
  }
  change(actor: Actor, change: EntryChange): void {
    this.lines.push({ kind: LogLineKind.Change, actor, change })
  }
  storageFailure(error: unknown): void {
    this.lines.push({ kind: LogLineKind.StorageFailure, error })
  }
  storageWait(waitMs: number): void {
    this.lines.push({ kind: LogLineKind.StorageWait, waitMs })
  }
  storageRetry(error: unknown, delayMs: number): void {
    this.lines.push({ kind: LogLineKind.StorageRetry, error, delayMs })
  }
  storageSlow(timeoutMs: number): void {
    this.lines.push({ kind: LogLineKind.StorageSlow, timeoutMs })
  }
  storageCopyNeeded(): void {
    this.lines.push({ kind: LogLineKind.StorageCopyNeeded })
  }
  storagePendingAtStop(count: number): void {
    this.lines.push({ kind: LogLineKind.StoragePendingAtStop, count })
  }
  storageKeysMaybeCut(prefix: string): void {
    this.lines.push({ kind: LogLineKind.StorageKeysMaybeCut, prefix })
  }
  adminStatusSignalFailed(error: unknown): void {
    this.lines.push({ kind: LogLineKind.AdminStatusSignalFailed, error })
  }
  convarWatchUnavailable(error: unknown): void {
    this.lines.push({ kind: LogLineKind.ConvarWatchUnavailable, error })
  }
  storagePendingOnEmptyTables(journal: PendingJournalView): void {
    this.lines.push({ kind: LogLineKind.StoragePendingOnEmptyTables, journal })
  }
  storagePendingUnreadable(unreadable: number, readable: number): void {
    this.lines.push({ kind: LogLineKind.StoragePendingUnreadable, unreadable, readable })
  }
  kinds(): readonly string[] {
    return this.lines.map((line) => line.kind)
  }
  changes(): { actor: Actor, change: EntryChange }[] {
    return this.lines.flatMap((line) => (line.kind === LogLineKind.Change ? [{ actor: line.actor, change: line.change }] : []))
  }
}

export interface FakePorts extends AccessPorts {
  readonly repository: FakeRepository
  readonly identity: FakeIdentity
  readonly control: FakeControl
  readonly config: FakeConfig
  readonly queueSwitch: FakeQueueSwitch
  readonly log: FakeLog
  readonly clock: ManualClock
  readonly writeBacklog: FakeWriteBacklog
  readonly groupLevels: FakeGroupLevels
}

export function fakePorts(stored: StoredRecords = { records: [], settings: null }): FakePorts {
  return {
    repository: new FakeRepository(stored),
    identity: new FakeIdentity(),
    control: new FakeControl(),
    config: new FakeConfig(),
    queueSwitch: new FakeQueueSwitch(),
    log: new FakeLog(),
    clock: new ManualClock(),
    writeBacklog: new FakeWriteBacklog(),
    groupLevels: new FakeGroupLevels(),
  }
}

export class FakeWriteBacklog implements WriteBacklog {
  count = 0
  pendingWrites(): number {
    return this.count
  }
}

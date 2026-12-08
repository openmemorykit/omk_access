import type { ValueOf } from '@openmemorykit/core/shared'
import type { AcceptedKind } from '../../shared/accepted-kinds'
import type { PriorityLevel } from '../../shared/access-types'
import type { MessageKey } from '../../shared/message-key'
import type { AdmissionDecision } from '../domain/admission-decision'
import type { AccessSettings, PlayerRecord } from '../domain/player-record'
import type { Result } from '../../shared/result'

export interface Clock {
  now(): number
}

export type Translate = (key: MessageKey, params?: Record<string, string | number>) => string

export interface StoredRecords {
  readonly records: readonly PlayerRecord[]
  readonly settings: AccessSettings | null
}

export interface AccessRepository {
  load(): StoredRecords
  saveRecord(record: PlayerRecord): void
  deleteRecord(identifier: string): void
  saveSettings(settings: AccessSettings): void
}

export interface PlayerIdentity {
  identifiersOf(source: number): readonly string[]
  nameOf(source: number): string
  connectedIdentifiers(): ReadonlySet<string>
}

export interface AccessControl {
  canAdminister(source: number): boolean
  canBypass(source: number): boolean
}

export interface AccessConfig {
  acceptedKinds(): readonly AcceptedKind[]
  contactLine(): string
  priorityLevels(): readonly PriorityLevel[]
}

export interface QueueSwitch {
  apply(enabled: boolean): void
}

export const ActorKind = { Player: 'player', Console: 'console' } as const
export type ActorKind = ValueOf<typeof ActorKind>

export type Actor =
  | { readonly kind: typeof ActorKind.Player, readonly source: number, readonly name: string }
  | { readonly kind: typeof ActorKind.Console }

export const ChangeKind = {
  Added: 'added',
  Removed: 'removed',
  Priority: 'priority',
  RecordRemoved: 'recordRemoved',
  WhitelistEnabled: 'whitelistEnabled',
  QueueEnabled: 'queueEnabled',
} as const
export type ChangeKind = ValueOf<typeof ChangeKind>

export type EntryChange =
  | { readonly kind: typeof ChangeKind.Added | typeof ChangeKind.Removed, readonly identifier: string }
  | { readonly kind: typeof ChangeKind.Priority, readonly identifier: string, readonly priority: string | null }
  | { readonly kind: typeof ChangeKind.RecordRemoved, readonly identifier: string }
  | { readonly kind: typeof ChangeKind.WhitelistEnabled | typeof ChangeKind.QueueEnabled, readonly enabled: boolean }

export interface AccessLog {
  decision(decision: AdmissionDecision, playerName: string): void
  repeatedRefusals(shownIdentifier: string | null, count: number): void
  repeatedUnavailable(count: number): void
  change(actor: Actor, change: EntryChange): void
  storageFailure(error: unknown): void
  storageWait(waitMs: number): void
  storageRetry(error: unknown, delayMs: number): void
  storageSlow(timeoutMs: number): void
  storageCopyNeeded(): void
  storagePendingAtStop(count: number): void
  storageKeysMaybeCut(prefix: string): void
  adminStatusSignalFailed(error: unknown): void
  convarWatchUnavailable(error: unknown): void
  storagePendingOnEmptyTables(journal: PendingJournalView): void
  storagePendingUnreadable(unreadable: number, readable: number): void
}

export interface PendingJournalView {
  readonly count: number
  readonly settingsIncluded: boolean
  readonly kvpHoldsData: boolean
}

export const StorageStatus = { Ready: 'ready', Unavailable: 'unavailable' } as const
export type StorageStatus = ValueOf<typeof StorageStatus>

export interface StatusView {
  readonly whitelistEnabled: boolean
  readonly total: number
  readonly prioritized: number
  readonly acceptedKinds: readonly AcceptedKind[]
  readonly levels: readonly PriorityLevel[]
  readonly storage: StorageStatus
  readonly lastDecisions: readonly AdmissionDecision[]
  readonly pendingWrites: number
}

export interface AccessPorts {
  readonly repository: AccessRepository
  readonly identity: PlayerIdentity
  readonly control: AccessControl
  readonly config: AccessConfig
  readonly queueSwitch: QueueSwitch
  readonly log: AccessLog
  readonly clock: Clock
  readonly writeBacklog: WriteBacklog
  readonly groupLevels: ConnectingGroupLevels
}

export type SqlValue = string | number | boolean | null

export interface SqlStatement {
  readonly sql: string
  readonly parameters: readonly SqlValue[]
}

export interface SqlClient {
  ready(): boolean
  query(statement: SqlStatement): Promise<readonly Record<string, unknown>[]>
  execute(statement: SqlStatement): Promise<number>
  transaction(statements: readonly SqlStatement[]): Promise<boolean>
}

export type SqlLateOutcome = Result<unknown, unknown>

const SQL_CALL_TIMEOUT_MESSAGE = 'the database call timed out, its outcome is not known yet'

export class SqlCallTimeout extends Error {
  override readonly name = 'SqlCallTimeout'

  constructor(readonly lateOutcome: Promise<SqlLateOutcome>) {
    super(SQL_CALL_TIMEOUT_MESSAGE)
  }
}

export interface WriteBacklog {
  pendingWrites(): number
}

export const NO_PENDING_WRITES = 0

export interface ConvarChangeWatch {
  onChange(convars: readonly string[], listener: (convar: string) => void): void
}

export interface Timer {
  after(milliseconds: number, task: () => void): () => void
}

export interface FrameworkBridge {
  groupOf(source: number): string | null
  groupOfConnecting(identifiers: readonly string[]): Promise<string | null>
}

export interface ConnectingGroupLevels {
  keepLevelsWhileQueued(source: number): readonly string[]
}

export interface HttpReply {
  readonly status: number
  readonly body: string
  readonly headers: Readonly<Record<string, string>>
}

export interface HttpGet {
  get(url: string, headers: Readonly<Record<string, string>>, timeoutMs: number): Promise<HttpReply | null>
}

export interface DiscordRoles {
  rolesOf(discordUserId: string): Promise<readonly string[] | null>
}

import type { ValueOf } from '@openmemorykit/core/shared'
import type { AcceptedKind } from '../../shared/accepted-kinds'
import type { PriorityLevel } from '../../shared/access-types'
import type { MessageKey } from '../../shared/message-key'
import type { AdmissionDecision } from '../domain/admission-decision'
import type { AccessSettings, PlayerRecord } from '../domain/player-record'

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
}

export const StorageStatus = { Ready: 'ready', Unavailable: 'unavailable' } as const
export type StorageStatus = ValueOf<typeof StorageStatus>

export interface StatusView {
  readonly whitelistEnabled: boolean
  readonly queueEnabled: boolean
  readonly total: number
  readonly prioritized: number
  readonly acceptedKinds: readonly AcceptedKind[]
  readonly levels: readonly PriorityLevel[]
  readonly storage: StorageStatus
  readonly lastDecisions: readonly AdmissionDecision[]
}

export interface AccessPorts {
  readonly repository: AccessRepository
  readonly identity: PlayerIdentity
  readonly control: AccessControl
  readonly config: AccessConfig
  readonly queueSwitch: QueueSwitch
  readonly log: AccessLog
  readonly clock: Clock
}

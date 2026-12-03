import type { ValueOf } from '@openmemorykit/core/shared'
import type { RecordView } from '../../shared/access-types'
import { ENTRY_LABEL_MAX_LENGTH } from '../../shared/limits'

export interface PlayerRecord {
  readonly identifier: string
  readonly label: string
  readonly allowed: boolean
  readonly priority: string | null
  readonly addedBy: string
  readonly addedAt: number
}

export interface AccessSettings {
  readonly whitelistEnabled: boolean
  readonly queueEnabled: boolean
}

export const DEFAULT_SETTINGS: AccessSettings = { whitelistEnabled: false, queueEnabled: false }

export const StateKind = { Loaded: 'loaded', Unavailable: 'unavailable' } as const
export type StateKind = ValueOf<typeof StateKind>

export type LoadedState = { readonly kind: typeof StateKind.Loaded, readonly settings: AccessSettings, readonly records: ReadonlyMap<string, PlayerRecord> }

export type StoredState = LoadedState | { readonly kind: typeof StateKind.Unavailable }

export const UNAVAILABLE_STATE: StoredState = { kind: StateKind.Unavailable }

export function loadedState(settings: AccessSettings, records: readonly PlayerRecord[]): LoadedState {
  return { kind: StateKind.Loaded, settings, records: new Map(records.map((record) => [record.identifier, record])) }
}

export function isKept(record: PlayerRecord): boolean {
  return record.allowed || record.priority !== null
}

export function hasLevel(record: PlayerRecord): boolean {
  return record.priority !== null
}

export function labelFits(label: string): boolean {
  return label.length <= ENTRY_LABEL_MAX_LENGTH
}

export function labelOrKept(record: PlayerRecord, label: string | undefined): string {
  return label === undefined || label.length === 0 ? record.label : label
}

export function recordViewOf(record: PlayerRecord, online: ReadonlySet<string>): RecordView {
  return {
    identifier: record.identifier,
    label: record.label,
    addedAt: record.addedAt,
    online: online.has(record.identifier),
    allowed: record.allowed,
    priority: record.priority,
  }
}

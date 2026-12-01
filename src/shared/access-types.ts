import type { RejectedField, EntryError, RequestKind } from './access-events'

export interface PriorityLevel {
  readonly name: string
  readonly weight: number
}

export interface RecordView {
  readonly identifier: string
  readonly label: string
  readonly addedAt: number
  readonly online: boolean
  readonly allowed: boolean
  readonly priority: string | null
}

export interface RefusalView {
  readonly identifier: string
  readonly playerName: string
  readonly refusedAt: number
}

export interface ListPageData {
  readonly whitelistEnabled: boolean
  readonly page: number
  readonly pageCount: number
  readonly total: number
  readonly entries: readonly RecordView[]
}

export interface PriorityPageData {
  readonly page: number
  readonly pageCount: number
  readonly total: number
  readonly entries: readonly RecordView[]
}

export interface WaitingView {
  readonly position: number
  readonly playerName: string
  readonly levelName: string | null
  readonly waitedMs: number
}

export interface QueueView {
  readonly enabled: boolean
  readonly capacity: number
  readonly occupied: number
  readonly page: number
  readonly pageCount: number
  readonly total: number
  readonly waiting: readonly WaitingView[]
}

export type AccessRequest =
  | { readonly requestId: number, readonly kind: 'listPage', readonly page: number }
  | { readonly requestId: number, readonly kind: 'addEntry', readonly identifier: string, readonly label: string }
  | { readonly requestId: number, readonly kind: 'removeEntry', readonly identifier: string }
  | { readonly requestId: number, readonly kind: 'setWhitelistEnabled', readonly enabled: boolean }
  | { readonly requestId: number, readonly kind: 'recentRefusals' }
  | { readonly requestId: number, readonly kind: 'priorityPage', readonly page: number }
  | { readonly requestId: number, readonly kind: 'setPriority', readonly identifier: string, readonly priority: string | null, readonly label?: string }
  | { readonly requestId: number, readonly kind: 'queuePage', readonly page: number }
  | { readonly requestId: number, readonly kind: 'setQueueEnabled', readonly enabled: boolean }
  | { readonly requestId: number, readonly kind: 'adminStatus' }
  | { readonly requestId: number, readonly kind: 'removeRecord', readonly identifier: string }

export type RequestOf<Kind extends RequestKind> = Extract<AccessRequest, { readonly kind: Kind }>

export type ResponseData =
  | { readonly kind: 'listPage', readonly page: ListPageData, readonly levels: readonly PriorityLevel[] }
  | { readonly kind: 'addEntry', readonly entry: RecordView, readonly levels: readonly PriorityLevel[] }
  | { readonly kind: 'removeEntry', readonly entry: RecordView | null, readonly levels: readonly PriorityLevel[] }
  | { readonly kind: 'setWhitelistEnabled', readonly enabled: boolean }
  | { readonly kind: 'recentRefusals', readonly refusals: readonly RefusalView[] }
  | { readonly kind: 'priorityPage', readonly page: PriorityPageData, readonly levels: readonly PriorityLevel[] }
  | { readonly kind: 'setPriority', readonly entry: RecordView | null, readonly levels: readonly PriorityLevel[] }
  | { readonly kind: 'queuePage', readonly view: QueueView }
  | { readonly kind: 'setQueueEnabled', readonly enabled: boolean }
  | { readonly kind: 'adminStatus', readonly admin: boolean, readonly levels: readonly PriorityLevel[] }
  | { readonly kind: 'removeRecord', readonly identifier: string }

export type AccessResponse =
  | { readonly requestId: number, readonly outcome: 'done', readonly data: ResponseData }
  | { readonly requestId: number, readonly outcome: 'rejected', readonly error: EntryError, readonly field?: RejectedField }
  | { readonly requestId: number, readonly outcome: 'forbidden' }
  | { readonly requestId: number, readonly outcome: 'throttled' }

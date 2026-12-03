import type { ValueOf } from '@openmemorykit/core/shared'

export const AccessEvent = { Request: 'omk_access:request', Response: 'omk_access:response', AdminStatusStale: 'omk_access:adminStatusStale' } as const
export type AccessEvent = ValueOf<typeof AccessEvent>

export const RequestKind = {
  ListPage: 'listPage',
  AddEntry: 'addEntry',
  RemoveEntry: 'removeEntry',
  SetWhitelistEnabled: 'setWhitelistEnabled',
  RecentRefusals: 'recentRefusals',
  PriorityPage: 'priorityPage',
  SetPriority: 'setPriority',
  QueuePage: 'queuePage',
  SetQueueEnabled: 'setQueueEnabled',
  AdminStatus: 'adminStatus',
  RemoveRecord: 'removeRecord',
} as const
export type RequestKind = ValueOf<typeof RequestKind>

export const EntryError = {
  InvalidFormat: 'invalidFormat',
  KindNotAccepted: 'kindNotAccepted',
  Duplicate: 'duplicate',
  Full: 'full',
  LabelTooLong: 'labelTooLong',
  NotFound: 'notFound',
  Empty: 'empty',
  Unavailable: 'unavailable',
  UnknownLevel: 'unknownLevel',
} as const
export type EntryError = ValueOf<typeof EntryError>

export const Outcome = { Done: 'done', Rejected: 'rejected', Forbidden: 'forbidden', Throttled: 'throttled' } as const
export type Outcome = ValueOf<typeof Outcome>

export const RejectedField = { Identifier: 'identifier', Label: 'label', Priority: 'priority' } as const
export type RejectedField = ValueOf<typeof RejectedField>

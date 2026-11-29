export const RowPrefix = {
  WhitelistEntry: 'whitelist.entry-',
  Refusal: 'whitelist.refusal-',
  PriorityEntry: 'priority.entry-',
  Waiting: 'queue.waiting-',
} as const
export type RowPrefix = (typeof RowPrefix)[keyof typeof RowPrefix]

export const SectionId = {
  WhitelistEmpty: 'whitelist.empty',
  PriorityEmpty: 'priority.empty',
  PriorityNoLevels: 'priority.no-levels',
  PriorityUnknownLevel: 'priority.unknown-level',
  QueueEmpty: 'queue.empty',
  AddedAt: 'whitelist.added-at',
} as const

export const rowId = (prefix: RowPrefix, index: number): string => `${prefix}${index}`

export function indexOfRow(prefix: RowPrefix, rowIdentifier: string, count: number): number | undefined {
  return Array.from({ length: count }, (_unused, index) => index).find((index) => rowId(prefix, index) === rowIdentifier)
}

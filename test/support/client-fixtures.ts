import type { RecordView, ListPageData, PriorityPageData, QueueView, RefusalView } from '../../src/shared'
import { ENTRY } from './shared-fixtures'

export const LONG_PLAYER_NAME = 'N'.repeat(24)
export const LONG_LABEL = 'L'.repeat(32)

export function entryNumber(index: number, overrides: Partial<RecordView> = {}): RecordView {
  return { ...ENTRY, identifier: `license:${String(index).padStart(40, '0')}`, label: `Player ${index}`, ...overrides }
}

export function entriesOf(count: number): RecordView[] {
  return Array.from({ length: count }, (_unused, index) => entryNumber(index))
}

export function listPage(overrides: Partial<ListPageData> = {}): ListPageData {
  return { whitelistEnabled: true, page: 1, pageCount: 1, total: 3, entries: entriesOf(3), ...overrides }
}

export function priorityPage(overrides: Partial<PriorityPageData> = {}): PriorityPageData {
  return { page: 1, pageCount: 1, total: 3, entries: entriesOf(3).map((entry) => ({ ...entry, priority: 'vip' })), ...overrides }
}

export function refusalNumber(index: number): RefusalView {
  return { identifier: `license:${String(index).padStart(40, '0')}`, playerName: `Visitor ${index}`, refusedAt: 1_764_000_000_000 + index * 1000 }
}

export function queueView(overrides: Partial<QueueView> = {}): QueueView {
  return {
    enabled: true,
    capacity: 48,
    occupied: 47,
    page: 1,
    pageCount: 1,
    total: 3,
    waiting: [
      { position: 1, playerName: 'Sam', levelName: 'staff', waitedMs: 4000 },
      { position: 2, playerName: 'Robin', levelName: null, waitedMs: 95_000 },
      { position: 3, playerName: LONG_PLAYER_NAME, levelName: 'vip', waitedMs: 1000 },
    ],
    ...overrides,
  }
}

import type { AccessResponse, RecordView, PriorityLevel, QueueView } from '../../src/shared'

export const LICENSE_IDENTIFIER = `license:${'ab12'.repeat(10)}`
export const OTHER_IDENTIFIER = `license:${'cd34'.repeat(10)}`
export const REQUEST_ID = 7

export const LEVELS: readonly PriorityLevel[] = [
  { name: 'staff', weight: 100 },
  { name: 'vip', weight: 50 },
]

export function levelsOf(count: number): PriorityLevel[] {
  return Array.from({ length: count }, (_, index) => ({ name: `level${index}`, weight: index + 1 }))
}

export const RECORD_VIEW: RecordView = {
  identifier: LICENSE_IDENTIFIER,
  label: 'Alex',
  addedAt: 1_764_000_000_000,
  online: true,
  allowed: true,
  priority: 'vip',
}

export const QUEUE_VIEW: QueueView = {
  enabled: true,
  capacity: 48,
  occupied: 47,
  page: 1,
  pageCount: 1,
  total: 1,
  waiting: [{ position: 1, playerName: 'Sam', levelName: null, waitedMs: 4000 }],
}

export function done(data: Extract<AccessResponse, { outcome: 'done' }>['data']): AccessResponse {
  return { requestId: REQUEST_ID, outcome: 'done', data }
}

export function parsedJson(text: string): unknown {
  return JSON.parse(text)
}

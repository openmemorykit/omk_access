import type { RecordView, ListPageData, PriorityPageData } from '../../shared/access-types'
import { PAGE_SIZE } from '../../shared/limits'
import { recordViewOf, hasLevel, type PlayerRecord } from './player-record'

const FIRST_PAGE = 1

interface PageSlice {
  readonly page: number
  readonly pageCount: number
  readonly total: number
  readonly entries: readonly RecordView[]
}

function byAddedAtThenIdentifier(left: PlayerRecord, right: PlayerRecord): number {
  if (left.addedAt !== right.addedAt) return left.addedAt - right.addedAt
  if (left.identifier === right.identifier) return 0
  return left.identifier < right.identifier ? -1 : 1
}

function pageWithinBounds(page: number, pageCount: number): number {
  if (!Number.isSafeInteger(page)) return FIRST_PAGE
  return Math.min(Math.max(page, FIRST_PAGE), pageCount)
}

function sliceOf(records: readonly PlayerRecord[], page: number, online: ReadonlySet<string>): PageSlice {
  const sorted = [...records].sort(byAddedAtThenIdentifier)
  const pageCount = Math.max(FIRST_PAGE, Math.ceil(sorted.length / PAGE_SIZE))
  const shownPage = pageWithinBounds(page, pageCount)
  const start = (shownPage - FIRST_PAGE) * PAGE_SIZE
  const entries = sorted.slice(start, start + PAGE_SIZE).map((record) => recordViewOf(record, online))
  return { page: shownPage, pageCount, total: sorted.length, entries }
}

export function pageOf(records: readonly PlayerRecord[], page: number, online: ReadonlySet<string>, whitelistEnabled: boolean): ListPageData {
  const allowed = records.filter((record) => record.allowed)
  return { whitelistEnabled, ...sliceOf(allowed, page, online) }
}

export function priorityPageOf(records: readonly PlayerRecord[], page: number, online: ReadonlySet<string>): PriorityPageData {
  return sliceOf(records.filter(hasLevel), page, online)
}

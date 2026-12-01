import type { ListPageData, PriorityPageData, RefusalView } from '../../shared/access-types'
import { DEFAULT_SETTINGS, type PlayerRecord } from '../domain/player-record'
import { pageOf, priorityPageOf } from '../domain/record-pages'
import type { AccessContext } from './access-memory'

function recordsOf(context: AccessContext): readonly PlayerRecord[] {
  return [...(context.memory.loaded()?.records.values() ?? [])]
}

export function listPage(context: AccessContext, page: number): ListPageData {
  const { whitelistEnabled } = context.memory.loaded()?.settings ?? DEFAULT_SETTINGS
  return pageOf(recordsOf(context), page, context.ports.identity.connectedIdentifiers(), whitelistEnabled)
}

export function priorityPage(context: AccessContext, page: number): PriorityPageData {
  return priorityPageOf(recordsOf(context), page, context.ports.identity.connectedIdentifiers())
}

export function recentRefusals(context: AccessContext): readonly RefusalView[] {
  return context.memory.recentRefusals(context.ports.clock.now())
}

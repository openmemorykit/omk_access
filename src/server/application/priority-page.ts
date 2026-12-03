import type { PriorityPageData } from '../../shared/access-types'
import { priorityPageOf } from '../domain/record-pages'
import type { AccessContext } from './access-memory'
import { loadedRecords } from './loaded-records'

export function priorityPage(context: AccessContext, page: number): PriorityPageData {
  return priorityPageOf(loadedRecords(context), page, context.ports.identity.connectedIdentifiers())
}

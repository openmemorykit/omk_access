import type { ListPageData } from '../../shared/access-types'
import { DEFAULT_SETTINGS } from '../domain/player-record'
import { pageOf } from '../domain/record-pages'
import type { AccessContext } from './access-memory'
import { loadedRecords } from './loaded-records'

export function listPage(context: AccessContext, page: number): ListPageData {
  const { whitelistEnabled } = context.memory.loaded()?.settings ?? DEFAULT_SETTINGS
  return pageOf(loadedRecords(context), page, context.ports.identity.connectedIdentifiers(), whitelistEnabled)
}

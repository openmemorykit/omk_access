import { EntryError } from '../../shared/access-events'
import type { ListPageData } from '../../shared/access-types'
import { pageOf } from '../domain/record-pages'
import { fail, succeed, type Result } from '../domain/results'
import type { AccessContext } from './access-memory'
import { loadedRecords } from './loaded-records'

export function listPage(context: AccessContext, page: number): Result<ListPageData, typeof EntryError.Unavailable> {
  const state = context.memory.loaded()
  if (state === null) return fail(EntryError.Unavailable)
  return succeed(pageOf(loadedRecords(context), page, context.ports.identity.connectedIdentifiers(), state.settings.whitelistEnabled))
}

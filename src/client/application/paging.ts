import type { PageLinkIds } from '../domain/page-links'

export const FIRST_PAGE = 1

export function targetPage(itemId: string, ids: PageLinkIds, currentPage: number): number | undefined {
  if (itemId === ids.previous) return currentPage - 1
  return itemId === ids.next ? currentPage + 1 : undefined
}

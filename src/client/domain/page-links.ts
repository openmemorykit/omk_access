import { ItemKind, type Item } from '@openmemorykit/ui/contract'
import type { Translate } from './translate'

const FIRST_PAGE = 1

export interface PageLinkIds {
  readonly previous: string
  readonly next: string
}

export interface PagePosition {
  readonly page: number
  readonly pageCount: number
}

export interface PageLinks {
  readonly previous: readonly Item[]
  readonly next: readonly Item[]
}

function pageLink(id: string, labelKey: 'ui.page.previous' | 'ui.page.next', target: PagePosition, translate: Translate): Item {
  return { id, kind: ItemKind.Link, label: translate(labelKey), value: translate('ui.page.position', { page: target.page, pageCount: target.pageCount }) }
}

export function pageLinks(ids: PageLinkIds, position: PagePosition, translate: Translate): PageLinks {
  const { page, pageCount } = position
  return {
    previous: page > FIRST_PAGE ? [pageLink(ids.previous, 'ui.page.previous', { page: page - 1, pageCount }, translate)] : [],
    next: page < pageCount ? [pageLink(ids.next, 'ui.page.next', { page: page + 1, pageCount }, translate)] : [],
  }
}

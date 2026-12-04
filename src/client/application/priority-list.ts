import { buildPriorityPanel } from '../domain/priority-panel'
import { RowPrefix, indexOfRow } from '../domain/row-ids'
import { PriorityItem, PriorityPanel, RequestKind, type PriorityLevel, type PriorityPageData } from '../../shared'
import type { AccessGateway } from './access-gateway'
import type { AccessSession } from './access-session'
import { FIRST_PAGE, targetPage } from './paging'
import type { PlayerRecord, RecordOrigin } from './player-record'
import type { AccessUi, Translate } from './ports'
import type { PriorityAdd, ReceivedRecord } from './priority-add'

export interface PriorityListParts {
  readonly ui: Pick<AccessUi, 'updatePanel'>
  readonly session: AccessSession
  readonly gateway: AccessGateway
  readonly translate: Translate
  readonly record: PlayerRecord
  readonly form: PriorityAdd
}

const EMPTY_VIEW: PriorityPageData = { page: FIRST_PAGE, pageCount: FIRST_PAGE, total: 0, entries: [] }
const PAGE_LINKS = { previous: PriorityItem.PreviousPage, next: PriorityItem.NextPage } as const

export class PriorityList {
  private view: PriorityPageData = EMPTY_VIEW
  private levels: readonly PriorityLevel[] = []
  private readonly origin: RecordOrigin = { parentId: PriorityPanel.List, refresh: () => this.levelsOfReloadedPage() }

  constructor(private readonly parts: PriorityListParts) {}

  async open(): Promise<boolean> {
    if (!(await this.fetch(FIRST_PAGE))) return false
    this.parts.session.openRootMenu(this.panel(), { onSelect: (itemId) => void this.select(itemId) })
    return true
  }

  private panel(): ReturnType<typeof buildPriorityPanel> {
    return buildPriorityPanel(this.view, this.levels, this.parts.translate)
  }

  private async fetch(page: number): Promise<boolean> {
    const data = await this.parts.gateway.callForData<typeof RequestKind.PriorityPage>({ kind: RequestKind.PriorityPage, page })
    if (data === undefined) return false
    this.view = data.page
    this.levels = data.levels
    return true
  }

  private async loadPage(page: number): Promise<boolean> {
    const fetched = await this.fetch(page)
    if (fetched) this.parts.ui.updatePanel(this.panel())
    return fetched
  }

  private async levelsOfReloadedPage(): Promise<readonly PriorityLevel[] | undefined> {
    return (await this.loadPage(this.view.page)) ? this.levels : undefined
  }

  private async reopenWithRecord(received: ReceivedRecord | undefined): Promise<void> {
    const opened = await this.open()
    if (opened && received !== undefined) this.parts.record.open(received.record, received.levels, this.origin)
  }

  private async select(itemId: string): Promise<void> {
    const target = targetPage(itemId, PAGE_LINKS, this.view.page)
    const index = indexOfRow(RowPrefix.PriorityEntry, itemId, this.view.entries.length)
    const chosen = index === undefined ? undefined : this.view.entries[index]
    if (itemId === PriorityItem.Add) this.parts.form.open(this.levels, (received) => void this.reopenWithRecord(received))
    else if (target !== undefined) await this.loadPage(target)
    else if (chosen !== undefined) this.parts.record.open(chosen, this.levels, this.origin)
  }
}

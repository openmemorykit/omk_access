import { NotificationTone, type FieldValue, type MenuPanel } from '@openmemorykit/ui/contract'
import { buildListPanel } from '../domain/list-panel'
import { EntryErrorKey } from '../domain/entry-errors'
import { RowPrefix, indexOfRow } from '../domain/row-ids'
import { EntryError, RequestKind, WhitelistItem, WhitelistPanel, type ListPageData, type PriorityLevel } from '../../shared'
import { GatewayStatus, type AccessGateway } from './access-gateway'
import type { AccessSession } from './access-session'
import type { Notifier } from './notifier'
import { FIRST_PAGE, targetPage } from './paging'
import type { PlayerRecord, RecordOrigin } from './player-record'
import type { AccessUi, Translate } from './ports'
import type { WhitelistAdd } from './whitelist-add'
import type { WhitelistRefused } from './whitelist-refused'

export interface WhitelistListParts {
  readonly ui: Pick<AccessUi, 'updatePanel'>
  readonly session: AccessSession
  readonly gateway: AccessGateway
  readonly notifier: Notifier
  readonly translate: Translate
  readonly record: PlayerRecord
  readonly form: WhitelistAdd
  readonly refused: WhitelistRefused
}

const EMPTY_VIEW: ListPageData = { whitelistEnabled: false, page: FIRST_PAGE, pageCount: FIRST_PAGE, total: 0, entries: [] }
const PAGE_LINKS = { previous: WhitelistItem.PreviousPage, next: WhitelistItem.NextPage } as const

export class WhitelistList {
  private view: ListPageData = EMPTY_VIEW
  private levels: readonly PriorityLevel[] = []
  private readonly origin: RecordOrigin = { parentId: WhitelistPanel.List, refresh: () => this.levelsOfReloadedPage() }

  constructor(private readonly parts: WhitelistListParts) {}

  async open(): Promise<void> {
    if (!(await this.fetch(FIRST_PAGE))) return
    this.parts.session.openRootMenu(this.panel(), {
      onSelect: (itemId) => void this.select(itemId),
      onChange: (itemId, value) => void this.change(itemId, value),
    })
  }

  private panel(): MenuPanel {
    return buildListPanel(this.view, this.parts.translate)
  }

  private async fetch(page: number): Promise<boolean> {
    const data = await this.parts.gateway.callForData<typeof RequestKind.ListPage>({ kind: RequestKind.ListPage, page })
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

  private async select(itemId: string): Promise<void> {
    const { form, refused } = this.parts
    const { entries } = this.view
    const target = targetPage(itemId, PAGE_LINKS, this.view.page)
    const index = indexOfRow(RowPrefix.WhitelistEntry, itemId, entries.length)
    const chosen = index === undefined ? undefined : entries[index]
    if (itemId === WhitelistItem.Add) form.open(null, () => void this.open())
    else if (itemId === WhitelistItem.Refused) await refused.open((prefill) => form.open(prefill, () => void this.open()))
    else if (target !== undefined) await this.loadPage(target)
    else if (chosen !== undefined) this.parts.record.open(chosen, this.levels, this.origin)
  }

  private async change(itemId: string, value: FieldValue): Promise<void> {
    if (itemId !== WhitelistItem.Enabled || typeof value !== 'boolean') return
    const { gateway, notifier, ui } = this.parts
    const reply = await gateway.callReportingFailures<typeof RequestKind.SetWhitelistEnabled>({ kind: RequestKind.SetWhitelistEnabled, enabled: value })
    if (reply.status === GatewayStatus.Closed) return
    if (reply.status === GatewayStatus.Data) {
      this.view = { ...this.view, whitelistEnabled: reply.data.enabled }
      notifier.say(NotificationTone.Success, reply.data.enabled ? 'ui.notify.whitelistOn' : 'ui.notify.whitelistOff')
    } else if (reply.status === GatewayStatus.Rejected) {
      notifier.say(NotificationTone.Warning, reply.error === EntryError.Empty ? 'ui.notify.emptyWhitelist' : EntryErrorKey[reply.error])
    }
    ui.updatePanel(this.panel())
  }
}

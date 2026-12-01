import { NotificationTone, type FieldValue } from '@openmemorykit/ui/contract'
import { EntryErrorKey } from '../domain/entry-errors'
import { buildQueuePanel } from '../domain/queue-panel'
import { QueueItem, RequestKind, type QueueView } from '../../shared'
import { GatewayStatus, type AccessGateway } from './access-gateway'
import type { AccessSession } from './access-session'
import type { Notifier } from './notifier'
import { FIRST_PAGE, targetPage } from './paging'
import type { AccessUi, Translate } from './ports'

export interface QueueScreenParts {
  readonly ui: Pick<AccessUi, 'updatePanel'>
  readonly session: AccessSession
  readonly gateway: AccessGateway
  readonly notifier: Notifier
  readonly translate: Translate
}

const EMPTY_VIEW: QueueView = { enabled: false, capacity: 0, occupied: 0, page: FIRST_PAGE, pageCount: FIRST_PAGE, total: 0, waiting: [] }
const PAGE_LINKS = { previous: QueueItem.PreviousPage, next: QueueItem.NextPage } as const

export class QueueScreen {
  private view: QueueView = EMPTY_VIEW

  constructor(private readonly parts: QueueScreenParts) {}

  async open(): Promise<void> {
    if (!(await this.fetch(FIRST_PAGE))) return
    this.parts.session.openRootMenu(buildQueuePanel(this.view, this.parts.translate), {
      onSelect: (itemId) => void this.select(itemId),
      onChange: (itemId, value) => void this.change(itemId, value),
    })
  }

  private async fetch(page: number): Promise<boolean> {
    const data = await this.parts.gateway.callForData<typeof RequestKind.QueuePage>({ kind: RequestKind.QueuePage, page })
    if (data === undefined) return false
    this.view = data.view
    return true
  }

  private async loadPage(page: number): Promise<void> {
    if (await this.fetch(page)) this.redraw()
  }

  private redraw(): void {
    this.parts.ui.updatePanel(buildQueuePanel(this.view, this.parts.translate))
  }

  private async select(itemId: string): Promise<void> {
    const target = targetPage(itemId, PAGE_LINKS, this.view.page)
    if (itemId === QueueItem.Refresh) await this.loadPage(this.view.page)
    else if (target !== undefined) await this.loadPage(target)
  }

  private async change(itemId: string, value: FieldValue): Promise<void> {
    if (itemId !== QueueItem.Enabled || typeof value !== 'boolean') return
    const reply = await this.parts.gateway.callReportingFailures<typeof RequestKind.SetQueueEnabled>({ kind: RequestKind.SetQueueEnabled, enabled: value })
    if (reply.status === GatewayStatus.Closed) return
    if (reply.status === GatewayStatus.Data) {
      this.view = { ...this.view, enabled: reply.data.enabled }
      this.parts.notifier.say(NotificationTone.Success, reply.data.enabled ? 'ui.notify.queueOn' : 'ui.notify.queueOff')
    } else if (reply.status === GatewayStatus.Rejected) {
      this.parts.notifier.say(NotificationTone.Warning, EntryErrorKey[reply.error])
    }
    this.redraw()
  }
}

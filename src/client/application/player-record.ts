import { ContractVersion, NotificationTone, type ConfirmRequest, type FieldValue } from '@openmemorykit/ui/contract'
import { buildEntryPanel } from '../domain/entry-panel'
import { EntryErrorKey } from '../domain/entry-errors'
import { priorityOfOption } from '../domain/priority-options'
import { EntryError, PriorityItem, RequestKind, WhitelistItem, WhitelistPanel, type EntryView, type MessageKey, type PriorityLevel } from '../../shared'
import { GatewayStatus, type AccessGateway, type GatewayReply } from './access-gateway'
import type { Notifier } from './notifier'
import type { AccessUi, Translate } from './ports'

export interface RecordOrigin {
  readonly parentId: string
  refresh(): Promise<readonly PriorityLevel[] | undefined>
}

export interface PlayerRecordParts {
  readonly ui: Pick<AccessUi, 'pushMenu' | 'updatePanel' | 'closePanel' | 'confirm'>
  readonly gateway: AccessGateway
  readonly notifier: Notifier
  readonly translate: Translate
}

interface RecordView {
  readonly entry: EntryView
  readonly levels: readonly PriorityLevel[]
}

type EntryKinds = typeof RequestKind.AddEntry | typeof RequestKind.RemoveEntry | typeof RequestKind.SetPriority
type EntryReply = GatewayReply<EntryKinds>

export class PlayerRecord {
  constructor(private readonly parts: PlayerRecordParts) {}

  open(entry: EntryView, levels: readonly PriorityLevel[], origin: RecordOrigin): void {
    new RecordScreen(this.parts, { entry, levels }, origin).show()
  }
}

class RecordScreen {
  constructor(private readonly parts: PlayerRecordParts, private view: RecordView, private readonly origin: RecordOrigin) {}

  show(): void {
    this.parts.ui.pushMenu(this.panel(), this.origin.parentId, {
      onSelect: (itemId) => {
        if (itemId === WhitelistItem.Remove) void this.removeAfterConfirmation()
      },
      onChange: (itemId, value) => void this.change(itemId, value),
    })
  }

  private panel(): ReturnType<typeof buildEntryPanel> {
    return buildEntryPanel(this.view.entry, this.view.levels, this.parts.translate)
  }

  private redraw(): void {
    this.parts.ui.updatePanel(this.panel())
  }

  private async change(itemId: string, value: FieldValue): Promise<void> {
    if (itemId === WhitelistItem.Allowed && typeof value === 'boolean') await this.setAllowed(value)
    else if (itemId === PriorityItem.Level && typeof value === 'string') await this.setLevel(value)
  }

  private async setAllowed(allowed: boolean): Promise<void> {
    const { gateway } = this.parts
    const { identifier, label } = this.view.entry
    if (allowed) await this.apply(await gateway.callReportingFailures<typeof RequestKind.AddEntry>({ kind: RequestKind.AddEntry, identifier, label }), 'ui.notify.added')
    else await this.apply(await gateway.callReportingFailures<typeof RequestKind.RemoveEntry>({ kind: RequestKind.RemoveEntry, identifier }), 'ui.notify.removed')
  }

  private async setLevel(optionId: string): Promise<void> {
    const priority = priorityOfOption(optionId)
    if (priority === undefined) return this.redraw()
    const { identifier } = this.view.entry
    const reply = await this.parts.gateway.callReportingFailures<typeof RequestKind.SetPriority>({ kind: RequestKind.SetPriority, identifier, priority })
    await this.apply(reply, 'ui.notify.priorityChanged')
  }

  private async apply(reply: EntryReply, successKey: MessageKey): Promise<void> {
    const { ui, notifier } = this.parts
    if (reply.status === GatewayStatus.Closed) return
    if (reply.status === GatewayStatus.Rejected) return this.recoverFrom(reply.error)
    if (reply.status === GatewayStatus.Failed) return this.redraw()
    notifier.say(NotificationTone.Success, successKey)
    if (reply.data.entry === null) ui.closePanel(WhitelistPanel.Entry)
    else {
      this.view = { entry: reply.data.entry, levels: reply.data.levels }
      this.redraw()
    }
    await this.origin.refresh()
  }

  private async recoverFrom(error: EntryError): Promise<void> {
    const levelIsGone = error === EntryError.UnknownLevel
    this.parts.notifier.say(NotificationTone.Warning, levelIsGone ? 'ui.notify.unknownLevel' : EntryErrorKey[error])
    this.redraw()
    if (levelIsGone) await this.redrawWithLevelsOfRefreshedList()
  }

  private async redrawWithLevelsOfRefreshedList(): Promise<void> {
    const levels = await this.origin.refresh()
    if (levels === undefined) return
    this.view = { ...this.view, levels }
    this.redraw()
  }

  private confirmation(): ConfirmRequest {
    const { translate } = this.parts
    return {
      version: ContractVersion.V1,
      id: WhitelistItem.Remove,
      title: translate('ui.entry.removeTitle'),
      text: translate('ui.entry.removeText'),
      confirmLabel: translate('ui.entry.removeConfirm'),
      cancelLabel: translate('ui.entry.removeCancel'),
      danger: true,
    }
  }

  private async removeAfterConfirmation(): Promise<void> {
    const { ui, gateway, notifier } = this.parts
    if (!(await ui.confirm(this.confirmation()))) return
    const reply = await gateway.callReportingFailures<typeof RequestKind.RemoveRecord>({ kind: RequestKind.RemoveRecord, identifier: this.view.entry.identifier })
    if (reply.status === GatewayStatus.Rejected) notifier.say(NotificationTone.Warning, EntryErrorKey[reply.error])
    if (reply.status !== GatewayStatus.Data) return
    ui.closePanel(WhitelistPanel.Entry)
    notifier.say(NotificationTone.Success, 'ui.notify.recordRemoved')
    await this.origin.refresh()
  }
}

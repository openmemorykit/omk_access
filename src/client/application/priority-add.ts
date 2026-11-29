import { CloseReason, FormOutcome, NotificationTone, type FieldValue, type FormResult } from '@openmemorykit/ui/contract'
import { PriorityFormFields, formRejection } from '../domain/entry-errors'
import { buildPriorityAddForm } from '../domain/priority-add-form'
import { priorityOfOption } from '../domain/priority-options'
import { EntryError, PriorityField, RequestKind, type EntryView, type PriorityLevel } from '../../shared'
import { GatewayStatus, type AccessGateway } from './access-gateway'
import type { AccessSession } from './access-session'
import { rejectionResult, textOf } from './form-outcome'
import type { Notifier } from './notifier'
import type { Translate } from './ports'

export interface PriorityAddParts {
  readonly session: AccessSession
  readonly gateway: AccessGateway
  readonly notifier: Notifier
  readonly translate: Translate
}

export interface ReceivedRecord {
  readonly entry: EntryView
  readonly levels: readonly PriorityLevel[]
}

export class PriorityAdd {
  constructor(private readonly parts: PriorityAddParts) {}

  open(levels: readonly PriorityLevel[], onClosed: (received: ReceivedRecord | undefined) => void): void {
    let received: ReceivedRecord | undefined
    this.parts.session.openRootForm(buildPriorityAddForm(levels, this.parts.translate), {
      onSubmit: async (values) => {
        const result = await this.submit(values)
        received = result.received
        return result.form
      },
      onClose: (reason) => {
        if (reason === CloseReason.ClosedByOwner) onClosed(received)
      },
    })
  }

  private async submit(values: Readonly<Record<string, FieldValue>>): Promise<{ form: FormResult, received: ReceivedRecord | undefined }> {
    const { gateway, notifier, translate } = this.parts
    const priority = priorityOfOption(textOf(values, PriorityField.Level))
    if (priority === undefined || priority === null) return { form: formRejection(EntryError.UnknownLevel, PriorityFormFields, translate), received: undefined }
    const reply = await gateway.call<typeof RequestKind.SetPriority>({
      kind: RequestKind.SetPriority,
      identifier: textOf(values, PriorityField.Identifier).trim(),
      priority,
      label: textOf(values, PriorityField.Label),
    })
    if (reply.status !== GatewayStatus.Data) return { form: rejectionResult(reply, PriorityFormFields, translate), received: undefined }
    notifier.say(NotificationTone.Success, 'ui.notify.priorityAdded')
    const { entry, levels } = reply.data
    return { form: { outcome: FormOutcome.Accepted }, received: entry === null ? undefined : { entry, levels } }
  }
}

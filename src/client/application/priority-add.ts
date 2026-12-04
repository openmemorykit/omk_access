import { FormOutcome, NotificationTone, type FieldValue, type FormResult } from '@openmemorykit/ui/contract'
import { PriorityFormFields, formRejection } from '../domain/entry-errors'
import { buildPriorityAddForm } from '../domain/priority-add-form'
import { priorityOfOption } from '../domain/priority-options'
import { EntryError, PriorityField, RequestKind, type RecordView, type PriorityLevel } from '../../shared'
import { GatewayStatus, type AccessGateway } from './access-gateway'
import type { AccessSession } from './access-session'
import { rejectionResult, reopensTheListAfter, textOf } from './form-outcome'
import type { Notifier } from './notifier'
import type { Translate } from './ports'

export interface PriorityAddParts {
  readonly session: AccessSession
  readonly gateway: AccessGateway
  readonly notifier: Notifier
  readonly translate: Translate
}

export interface ReceivedRecord {
  readonly record: RecordView
  readonly levels: readonly PriorityLevel[]
}

export class PriorityAdd {
  constructor(private readonly parts: PriorityAddParts) {}

  open(levels: readonly PriorityLevel[], onClosed: (recordToShow: ReceivedRecord | undefined) => void): void {
    let recordToShow: ReceivedRecord | undefined
    this.parts.session.openRootForm(buildPriorityAddForm(levels, this.parts.translate), {
      onSubmit: (values) => this.submit(values, (accepted) => void (recordToShow = accepted)),
      onClose: (reason) => {
        if (reopensTheListAfter(reason)) onClosed(recordToShow)
      },
    })
  }

  private async submit(values: Readonly<Record<string, FieldValue>>, rememberRecordToShow: (accepted: ReceivedRecord | undefined) => void): Promise<FormResult> {
    const { gateway, notifier, translate } = this.parts
    const priority = priorityOfOption(textOf(values, PriorityField.Level))
    if (priority === undefined || priority === null) return formRejection(EntryError.UnknownLevel, PriorityFormFields, translate)
    const reply = await gateway.call<typeof RequestKind.SetPriority>({
      kind: RequestKind.SetPriority,
      identifier: textOf(values, PriorityField.Identifier).trim(),
      priority,
      label: textOf(values, PriorityField.Label),
    })
    if (reply.status !== GatewayStatus.Data) return rejectionResult(reply, PriorityFormFields, translate)
    notifier.say(NotificationTone.Success, 'ui.notify.priorityAdded')
    const { entry: record, levels } = reply.data
    rememberRecordToShow(record === null ? undefined : { record, levels })
    return { outcome: FormOutcome.Accepted }
  }
}

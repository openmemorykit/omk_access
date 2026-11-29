import { CloseReason, FormOutcome, NotificationTone, type FieldValue, type FormResult } from '@openmemorykit/ui/contract'
import { buildAddForm } from '../domain/add-form'
import { WhitelistFormFields } from '../domain/entry-errors'
import type { FieldValues } from '../domain/form-fields'
import { RequestKind, WhitelistField } from '../../shared'
import { GatewayStatus, type AccessGateway } from './access-gateway'
import { rejectionResult, textOf } from './form-outcome'
import type { AccessSession } from './access-session'
import type { Notifier } from './notifier'
import type { Translate } from './ports'

export interface WhitelistAddParts {
  readonly session: AccessSession
  readonly gateway: AccessGateway
  readonly notifier: Notifier
  readonly translate: Translate
}

export class WhitelistAdd {
  constructor(private readonly parts: WhitelistAddParts) {}

  open(prefill: FieldValues | null, onClosed: () => void): void {
    this.parts.session.openRootForm(buildAddForm(prefill, this.parts.translate), {
      onSubmit: (values) => this.submit(values),
      onClose: (reason) => {
        if (reason === CloseReason.ClosedByOwner) onClosed()
      },
    })
  }

  private async submit(values: Readonly<Record<string, FieldValue>>): Promise<FormResult> {
    const { gateway, notifier, translate } = this.parts
    const reply = await gateway.call<typeof RequestKind.AddEntry>({
      kind: RequestKind.AddEntry,
      identifier: textOf(values, WhitelistField.Identifier).trim(),
      label: textOf(values, WhitelistField.Label),
    })
    if (reply.status !== GatewayStatus.Data) return rejectionResult(reply, WhitelistFormFields, translate)
    notifier.say(NotificationTone.Success, 'ui.notify.added')
    return { outcome: FormOutcome.Accepted }
  }
}

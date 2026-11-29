import { FormOutcome, type FormResult } from '@openmemorykit/ui/contract'
import { formRejection, type FieldTable } from '../domain/entry-errors'
import type { Translate } from '../domain/translate'
import { GatewayStatus, type ClosedReply, type FailedReply, type RejectedReply } from './access-gateway'

export function rejectionResult(reply: RejectedReply | FailedReply | ClosedReply, fields: FieldTable, translate: Translate): FormResult {
  switch (reply.status) {
    case GatewayStatus.Rejected:
      return formRejection(reply.error, fields, translate)
    case GatewayStatus.Failed:
      return { outcome: FormOutcome.Rejected, message: translate(reply.notice) }
    case GatewayStatus.Closed:
      return { outcome: FormOutcome.Rejected, message: translate('ui.notify.failed') }
  }
}

export function textOf(values: Readonly<Record<string, string | boolean>>, fieldId: string): string {
  const value = values[fieldId]
  return typeof value === 'string' ? value : ''
}

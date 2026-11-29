import type { UiClient } from '@openmemorykit/ui/sdk/core'
import { Outcome, type AccessResponse, type RequestKind, type RequestOf } from '../../shared'

export type { Translate } from '../domain/translate'

export type AccessUi = Pick<
  UiClient,
  'openMenu' | 'pushMenu' | 'openForm' | 'updatePanel' | 'closePanel' | 'confirm' | 'notify' | 'addRadialEntry' | 'removeRadialEntry'
>

export const AnswerOutcome = { ...Outcome, Timeout: 'timeout' } as const

export interface TimeoutAnswer {
  readonly outcome: typeof AnswerOutcome.Timeout
}

export interface AccessServer {
  request<Kind extends RequestKind>(request: Omit<RequestOf<Kind>, 'requestId'>): Promise<AccessResponse | TimeoutAnswer>
}

export interface AccessLog {
  warn(line: string): void
}

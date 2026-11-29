import type { MessageKey } from '../../shared/message-key'

export interface Clock {
  now(): number
}

export type Translate = (key: MessageKey, params?: Record<string, string | number>) => string

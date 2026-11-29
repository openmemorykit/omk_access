import type { MessageKey } from '../../shared'

export type Translate = (key: MessageKey, params?: Record<string, string | number>) => string

import type { Translate } from '../../src/server/application/ports'
import type { MessageKey } from '../../src/shared'

export interface TranslatedText {
  readonly key: MessageKey
  readonly params: Record<string, string | number>
}

export const echoTranslate: Translate = (key, params = {}) => JSON.stringify({ key, params })

export function decodeText(text: string | undefined): TranslatedText {
  return JSON.parse(text ?? '{}') as TranslatedText
}

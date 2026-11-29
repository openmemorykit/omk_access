import english from '../../locales/en.json'
import french from '../../locales/fr.json'
import type { MessageKey } from '../../src/shared'

type Texts = Readonly<Record<MessageKey, string>>

const PLACEHOLDER = /\{(\w+)\}/g

export function createTranslate(texts: Texts): (key: MessageKey, params?: Record<string, string | number>) => string {
  return (key, params = {}) => texts[key].replace(PLACEHOLDER, (_whole, name: string) => String(params[name] ?? `{${name}}`))
}

export const LOCALES = { en: english, fr: french } as const
export const translateEnglish = createTranslate(english)

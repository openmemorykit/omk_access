import { convarChoice, readConvar, type ConvarSource } from '@openmemorykit/core/shared'
import english from '../../../locales/en.json'
import french from '../../../locales/fr.json'
import type { ClientLog, Translate } from '../application/ports'
import type { MessageKey } from '../../shared'

export const LOCALE_CONVAR = 'omk_access_locale'

const Locale = { English: 'en', French: 'fr' } as const
type Locale = (typeof Locale)[keyof typeof Locale]

const TEXTS: Readonly<Record<Locale, Readonly<Record<MessageKey, string>>>> = { [Locale.English]: english, [Locale.French]: french }
const PLACEHOLDER = /\{(\w+)\}/g

export function createClientTranslate(source: ConvarSource, log: ClientLog): Translate {
  const { value: locale, warning } = readConvar<Locale>(source, LOCALE_CONVAR, convarChoice(Locale), Locale.English)
  if (warning !== null) log.warn(`convar ${LOCALE_CONVAR} is not a known language, using ${Locale.English}`)
  const texts = TEXTS[locale]
  return (key, params = {}) => texts[key].replace(PLACEHOLDER, (placeholder, name: string) => String(params[name] ?? placeholder))
}

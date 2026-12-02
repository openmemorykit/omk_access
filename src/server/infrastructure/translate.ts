import english from '../../../locales/en.json'
import french from '../../../locales/fr.json'
import type { MessageKey } from '../../shared/message-key'
import type { Translate } from '../application/ports'
import { CardText } from '../application/queue/waiting-message'
import { AdmissionKind, type AdmissionDecision } from '../domain/admission-decision'
import { Locale } from './locale'
import { printable } from '@openmemorykit/core/shared'

type Texts = Readonly<Record<MessageKey, string>>
type Params = Readonly<Record<string, string | number>>

const TEXTS: Readonly<Record<Locale, Texts>> = { [Locale.English]: english, [Locale.French]: french }

const PLACEHOLDER = /\{(\w+)\}/g
const QUEUE_POSITION: MessageKey = 'queue.position'
const RANK_AND_WAIT_KEYS: ReadonlySet<MessageKey> = new Set<MessageKey>([CardText.Rank, CardText.Waited])
const MILLISECONDS_PER_SECOND = 1000
const SECONDS_PER_MINUTE = 60
const HUNDRED = 100
const TEN = 10
const TEENS_FIRST = 11
const TEENS_LAST = 13
const ENGLISH_SUFFIXES: Readonly<Record<number, string>> = { 1: 'st', 2: 'nd', 3: 'rd' }
const ENGLISH_DEFAULT_SUFFIX = 'th'
const FRENCH_FIRST_SUFFIX = 'er'
const FRENCH_SUFFIX = 'e'

export const UNAVAILABLE_FALLBACK = 'Access control is unavailable. Try again later.'

export type RefusalText = (decision: AdmissionDecision) => string

function fill(template: string, params: Params): string {
  return template.replace(PLACEHOLDER, (placeholder, name: string) => String(params[name] ?? placeholder))
}

export function ordinal(rank: number, locale: Locale): string {
  if (locale === Locale.French) return `${rank}${rank === 1 ? FRENCH_FIRST_SUFFIX : FRENCH_SUFFIX}`
  const inTeens = rank % HUNDRED >= TEENS_FIRST && rank % HUNDRED <= TEENS_LAST
  const suffix = inTeens ? ENGLISH_DEFAULT_SUFFIX : (ENGLISH_SUFFIXES[rank % TEN] ?? ENGLISH_DEFAULT_SUFFIX)
  return `${rank}${suffix}`
}

export function formatDuration(translate: Translate, milliseconds: number): string {
  const totalSeconds = Math.floor(Math.max(0, milliseconds) / MILLISECONDS_PER_SECOND)
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE)
  if (minutes === 0) return translate('duration.seconds', { seconds: totalSeconds })
  return translate('duration.minutesSeconds', { minutes, seconds: totalSeconds % SECONDS_PER_MINUTE })
}

function countOf(params: Params, name: string): number {
  const count = Number(params[name] ?? 0)
  return Number.isFinite(count) ? count : 0
}

function rankAndWait(locale: Locale, plain: Translate, params: Params): Params {
  return { position: ordinal(countOf(params, 'position'), locale), wait: formatDuration(plain, countOf(params, 'waitedMs')) }
}

function queuePositionText(texts: Texts, locale: Locale, plain: Translate, params: Params): string {
  const level = String(params['level'] ?? '')
  const sentence = fill(texts[QUEUE_POSITION], {
    ...rankAndWait(locale, plain, params),
    total: countOf(params, 'total'),
    level: level.length === 0 ? texts['queue.level.none'] : level,
  })
  const extra = String(params['extra'] ?? '')
  return extra.length === 0 ? sentence : `${sentence} ${extra}`
}

export function createTranslate(locale: Locale): Translate {
  const texts = TEXTS[locale]
  const plain: Translate = (key, params = {}) => fill(texts[key], params)
  return (key, params = {}) => {
    if (key === QUEUE_POSITION) return queuePositionText(texts, locale, plain, params)
    if (RANK_AND_WAIT_KEYS.has(key)) return fill(texts[key], { ...params, ...rankAndWait(locale, plain, params) })
    return plain(key, params)
  }
}

function composedRefusal(translate: Translate, contactLine: () => string, decision: AdmissionDecision): string {
  if (decision.kind !== AdmissionKind.Refused) return translate('refusal.unavailable')
  const contact = contactLine()
  const sentence = decision.shownIdentifier === null
    ? translate('refusal.noIdentifier')
    : translate('refusal.whitelist', { identifier: printable(decision.shownIdentifier) })
  return contact.length === 0 ? sentence : `${sentence} ${contact}`
}

export function createRefusalText(translate: Translate, contactLine: () => string): RefusalText {
  return (decision) => {
    try {
      return composedRefusal(translate, contactLine, decision)
    } catch {
      return UNAVAILABLE_FALLBACK
    }
  }
}

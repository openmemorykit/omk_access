import type { WaitingCard, WaitingCardLink } from '../application/queue/ports'
import { printable } from '@openmemorykit/core/shared'
import { LINK_PREFIX } from './config'

export const CARD_VERSION = '1.0'
export const BAR_CELLS = 10
export const BAR_FULL = '▰'
export const BAR_EMPTY = '▱'

const MARKDOWN_SIGNS = /[\\[\]()*_`]/g

type CardElement = Readonly<Record<string, unknown>>

function harmless(text: string): string {
  return printable(text).replace(MARKDOWN_SIGNS, (sign) => `\\${sign}`)
}

function textBlock(text: string, style: CardElement): CardElement {
  return { type: 'TextBlock', text: harmless(text), wrap: true, ...style }
}

export function filledCells(place: number, total: number): number {
  return Math.min(BAR_CELLS, Math.max(1, Math.round(BAR_CELLS * (total - place + 1) / total)))
}

function barColumns(place: number, total: number): readonly CardElement[] {
  const filled = filledCells(place, total)
  const full = { type: 'Column', width: 'auto', items: [{ type: 'TextBlock', text: BAR_FULL.repeat(filled), color: 'accent', size: 'large' }] }
  if (filled === BAR_CELLS) return [full]
  const empty = { type: 'TextBlock', text: BAR_EMPTY.repeat(BAR_CELLS - filled), isSubtle: true, size: 'large' }
  return [full, { type: 'Column', width: 'auto', spacing: 'none', items: [empty] }]
}

function rankColumns(card: WaitingCard): readonly CardElement[] {
  const levelLine = card.level.length === 0 ? [] : [textBlock(`${card.levelLabel} ${card.level}`, { isSubtle: true, spacing: 'none' })]
  return [
    { type: 'Column', width: 'auto', items: [{ type: 'TextBlock', text: harmless(card.rank), size: 'extraLarge', weight: 'bolder', color: 'accent' }] },
    { type: 'Column', width: 'stretch', items: [textBlock(card.ofTotal, { size: 'medium' }), ...levelLine] },
  ]
}

function linkActions(link: WaitingCardLink | null): CardElement {
  return link === null || !link.url.startsWith(LINK_PREFIX) ? {} : { actions: [{ type: 'Action.OpenUrl', title: harmless(link.label), url: link.url }] }
}

export function renderWaitingCard(card: WaitingCard): string {
  const extraBlock = card.extra.length === 0 ? [] : [textBlock(card.extra, { isSubtle: true, spacing: 'medium' })]
  return JSON.stringify({
    type: 'AdaptiveCard',
    version: CARD_VERSION,
    body: [
      textBlock(card.title, { weight: 'bolder', isSubtle: true }),
      { type: 'ColumnSet', spacing: 'small', columns: rankColumns(card) },
      { type: 'ColumnSet', spacing: 'small', columns: barColumns(card.place, card.total) },
      textBlock(`${card.waitedLabel} ${card.waited}`, { isSubtle: true, size: 'small', spacing: 'none' }),
      ...extraBlock,
    ],
    ...linkActions(card.link),
  })
}

import { describe, expect, it } from 'vitest'
import type { WaitingCard } from '../../../src/server/application/queue/ports'
import { BAR_CELLS, BAR_EMPTY, BAR_FULL, CARD_VERSION, filledCells, renderWaitingCard } from '../../../src/server/infrastructure/waiting-card'

interface TextBlock {
  readonly type: string
  readonly text: string
  readonly [property: string]: unknown
}

interface Column {
  readonly type: string
  readonly width: string
  readonly items: readonly TextBlock[]
  readonly [property: string]: unknown
}

interface ColumnSet {
  readonly type: string
  readonly columns: readonly Column[]
  readonly [property: string]: unknown
}

interface RenderedCard {
  readonly type: string
  readonly version: string
  readonly body: readonly (TextBlock | ColumnSet)[]
  readonly actions?: readonly Record<string, unknown>[]
}

const SAMPLE: WaitingCard = {
  title: "File d'attente",
  rank: '3e',
  ofTotal: 'sur 12',
  place: 3,
  total: 12,
  levelLabel: 'Priorité',
  level: 'vip',
  waitedLabel: 'Attente',
  waited: '4 min 20 s',
  extra: 'Bienvenue ! Les places se libèrent vite.',
  link: { label: 'Discord', url: 'https://example.invalid/join' },
}

function rendered(card: WaitingCard): RenderedCard {
  return JSON.parse(renderWaitingCard(card)) as RenderedCard
}

function textsOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(textsOf)
  if (typeof value !== 'object' || value === null) return []
  const own = 'text' in value && typeof value.text === 'string' ? [value.text] : []
  return [...own, ...Object.values(value).flatMap(textsOf)]
}

function barOf(card: WaitingCard): string {
  const bar = rendered(card).body[2] as ColumnSet
  return bar.columns.map((column) => column.items.map((item) => item.text).join('')).join('')
}

describe('renderWaitingCard: shape of the chosen card (M1, direction B)', () => {
  it('renders the whole card of the sample, top to bottom', () => {
    expect(rendered(SAMPLE)).toEqual({
      type: 'AdaptiveCard',
      version: '1.0',
      body: [
        { type: 'TextBlock', text: "File d'attente", wrap: true, weight: 'bolder', isSubtle: true },
        {
          type: 'ColumnSet',
          spacing: 'small',
          columns: [
            { type: 'Column', width: 'auto', items: [{ type: 'TextBlock', text: '3e', size: 'extraLarge', weight: 'bolder', color: 'accent' }] },
            {
              type: 'Column',
              width: 'stretch',
              items: [
                { type: 'TextBlock', text: 'sur 12', wrap: true, size: 'medium' },
                { type: 'TextBlock', text: 'Priorité vip', wrap: true, isSubtle: true, spacing: 'none' },
              ],
            },
          ],
        },
        {
          type: 'ColumnSet',
          spacing: 'small',
          columns: [
            { type: 'Column', width: 'auto', items: [{ type: 'TextBlock', text: '▰'.repeat(8), color: 'accent', size: 'large' }] },
            { type: 'Column', width: 'auto', spacing: 'none', items: [{ type: 'TextBlock', text: '▱'.repeat(2), isSubtle: true, size: 'large' }] },
          ],
        },
        { type: 'TextBlock', text: 'Attente 4 min 20 s', wrap: true, isSubtle: true, size: 'small', spacing: 'none' },
        { type: 'TextBlock', text: 'Bienvenue ! Les places se libèrent vite.', wrap: true, isSubtle: true, spacing: 'medium' },
      ],
      actions: [{ type: 'Action.OpenUrl', title: 'Discord', url: 'https://example.invalid/join' }],
    })
  })

  it('uses Adaptive Cards 1.0 and the bar characters of the mock-up', () => {
    expect(CARD_VERSION).toBe('1.0')
    expect([BAR_CELLS, BAR_FULL, BAR_EMPTY]).toEqual([10, '▰', '▱'])
  })

  it('draws no level line when the level is empty', () => {
    const side = (rendered({ ...SAMPLE, level: '' }).body[1] as ColumnSet).columns[1]
    expect(side?.items.map((item) => item.text)).toEqual(['sur 12'])
  })

  it('has no actions key without a link', () => {
    expect(rendered({ ...SAMPLE, link: null })).not.toHaveProperty('actions')
  })

  it.each(['http://example.invalid/join', 'javascript:alert(1)', 'ftp://example.invalid', ''])('draws no button for the address %j, which is not https (t11 Nit 3)', (url) => {
    expect(rendered({ ...SAMPLE, link: { label: 'Discord', url } })).not.toHaveProperty('actions')
  })

  it('draws no free sentence block when the sentence is empty', () => {
    const body = rendered({ ...SAMPLE, extra: '' }).body
    expect(body).toHaveLength(4)
    expect((body[3] as TextBlock).text).toBe('Attente 4 min 20 s')
  })
})

describe('renderWaitingCard: the bar of ten cells', () => {
  it.each([
    [1, 12, 10],
    [3, 12, 8],
    [12, 12, 1],
    [1, 1, 10],
    [200, 200, 1],
    [2, 2, 5],
  ])('fills %i of %i with %i cells, never fewer than one', (place, total, filled) => {
    expect(filledCells(place, total)).toBe(filled)
  })

  it('draws a full bar in one column at the first place', () => {
    const card = { ...SAMPLE, place: 1, total: 12 }
    expect(barOf(card)).toBe('▰'.repeat(10))
    expect((rendered(card).body[2] as ColumnSet).columns).toHaveLength(1)
  })

  it('draws one full cell and nine empty ones at the last place', () => {
    expect(barOf({ ...SAMPLE, place: 12, total: 12 })).toBe(`▰${'▱'.repeat(9)}`)
  })

  it('draws a full bar when the player is alone', () => {
    expect(barOf({ ...SAMPLE, place: 1, total: 1 })).toBe('▰'.repeat(10))
  })
})

describe('renderWaitingCard: texts made harmless', () => {
  it('neutralises colour codes, quotes, braces and a lone surrogate, and stays valid JSON', () => {
    const json = renderWaitingCard({ ...SAMPLE, extra: 'Go ^1now "quoted" } {"type":"x"} \uD83D end' })
    const card = JSON.parse(json) as RenderedCard
    expect((card.body[4] as TextBlock).text).toBe('Go ^ 1now "quoted" } {"type":"x"}  end')
    expect(card.body).toHaveLength(5)
  })

  it('escapes the brackets and parentheses of a Markdown link, so no link is drawn', () => {
    const card = rendered({ ...SAMPLE, extra: 'See [x](http://exemple)' })
    expect((card.body[4] as TextBlock).text).toBe('See \\[x\\]\\(http://exemple\\)')
    expect(textsOf(card).some((text) => /(?<!\\)\]\(/.test(text))).toBe(false)
  })

  it('escapes the other Markdown signs and the backslash itself', () => {
    expect((rendered({ ...SAMPLE, extra: '*bold* _it_ `code` \\[' }).body[4] as TextBlock).text).toBe('\\*bold\\* \\_it\\_ \\`code\\` \\\\\\[')
  })

  it('escapes every text that comes from the application, the button title included', () => {
    const marked = '_x_'
    const card = rendered({
      title: marked, rank: marked, ofTotal: marked, place: 1, total: 1, levelLabel: marked, level: marked,
      waitedLabel: marked, waited: marked, extra: marked, link: { label: marked, url: 'https://example.invalid' },
    })
    const texts = [...textsOf(card).filter((text) => !text.startsWith(BAR_FULL)), String(card.actions?.[0]?.['title'])]
    expect(texts).toEqual(['\\_x\\_', '\\_x\\_', '\\_x\\_', '\\_x\\_ \\_x\\_', '\\_x\\_ \\_x\\_', '\\_x\\_', '\\_x\\_'])
  })

  it('neutralises a control character in a label', () => {
    expect(textsOf(rendered({ ...SAMPLE, title: 'Queue\n^2' }))[0]).toBe('Queue ^ 2')
  })
})

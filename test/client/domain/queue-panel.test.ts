import { ActionVariant, IDENTIFIER_PATTERN, ItemKind, MenuPanelSchema, type Item } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { buildQueuePanel } from '../../../src/client/domain/queue-panel'
import { PAGE_SIZE, QueueItem, QueuePanel } from '../../../src/shared'
import { LONG_PLAYER_NAME, queueView } from '../../support/client-fixtures'
import { identifiersOf, refusalsOf } from '../../support/contract-check'
import { LOCALES, createTranslate, translateEnglish } from '../../support/translate'

const ids = (items: readonly Item[]): string[] => items.map((item) => item.id)

describe('buildQueuePanel', () => {
  const panel = buildQueuePanel(queueView(), translateEnglish)

  it('has the toggle, Refresh, then one row per waiting player', () => {
    expect(panel.id).toBe(QueuePanel.List)
    expect(ids(panel.items)).toEqual([QueueItem.Enabled, QueueItem.Refresh, 'queue.waiting-0', 'queue.waiting-1', 'queue.waiting-2'])
  })

  it('shows the queue state received', () => {
    expect(panel.items[0]).toMatchObject({ kind: ItemKind.Toggle, value: true })
    expect(buildQueuePanel(queueView({ enabled: false }), translateEnglish).items[0]).toMatchObject({ value: false })
  })

  it('says how many wait and how many places are taken in the subtitle', () => {
    expect(panel.subtitle).toBe('3 waiting · 47/48 places')
  })

  it('shows the name, the level (none when there is none) and the wait, read only', () => {
    expect(panel.items.slice(2)).toMatchObject([
      { kind: ItemKind.Info, label: 'Sam', value: 'staff', description: 'Waiting for 4 s' },
      { kind: ItemKind.Info, label: 'Robin', value: 'none', description: 'Waiting for 1 min 35 s' },
      { kind: ItemKind.Info, label: LONG_PLAYER_NAME, value: 'vip', description: 'Waiting for 1 s' },
    ])
  })

  it('has no way to reorder the queue: Refresh is the only action', () => {
    const actions = panel.items.filter((item) => item.kind === ItemKind.Action)
    expect(actions).toMatchObject([{ id: QueueItem.Refresh, variant: ActionVariant.Secondary }])
    expect(panel.items.filter((item) => item.kind === ItemKind.Toggle)).toHaveLength(1)
    expect(panel.items.filter((item) => item.kind === ItemKind.Link)).toHaveLength(0)
  })

  it('says nobody waits in a row when the queue is empty', () => {
    const empty = buildQueuePanel(queueView({ total: 0, occupied: 12, waiting: [] }), translateEnglish)
    expect(empty.subtitle).toBe('0 waiting · 12/48 places')
    expect(empty.items.at(-1)).toMatchObject({ id: 'queue.empty', kind: ItemKind.Section, label: 'Nobody is waiting' })
  })

  it('pages when the queue is longer than a page', () => {
    const waiting = Array.from({ length: PAGE_SIZE }, (_unused, index) => ({ position: PAGE_SIZE + index + 1, playerName: `P${index}`, levelName: null, waitedMs: 1000 }))
    const second = buildQueuePanel(queueView({ page: 2, pageCount: 3, total: 120, waiting }), translateEnglish).items
    expect(ids(second).filter((id) => id.startsWith('queue.page'))).toEqual([QueueItem.PreviousPage, QueueItem.NextPage])
    expect(second.at(-1)).toMatchObject({ id: QueueItem.NextPage, value: '3/3' })
    const first = buildQueuePanel(queueView({ page: 1, pageCount: 3, total: 120, waiting }), translateEnglish).items
    expect(ids(first).filter((id) => id.startsWith('queue.page'))).toEqual([QueueItem.NextPage])
  })

  it.each(Object.entries(LOCALES))('passes the contract schema with a full page and 24-character names, in %s', (_language, texts) => {
    const waiting = Array.from({ length: PAGE_SIZE }, (_unused, index) => ({ position: index + 1, playerName: LONG_PLAYER_NAME, levelName: 'level7', waitedMs: 3_700_000 }))
    const full = buildQueuePanel(queueView({ page: 2, pageCount: 4, total: 200, waiting }), createTranslate(texts))
    expect(refusalsOf(MenuPanelSchema, full)).toBe('')
    expect(identifiersOf(full).every((id) => IDENTIFIER_PATTERN.test(id))).toBe(true)
  })
})

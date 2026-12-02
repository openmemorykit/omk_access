import { beforeEach, describe, expect, it } from 'vitest'
import type { WaitingCard } from '../../../../src/server/application/queue/ports'
import { createQueueHarness, decodeText, echoTranslate, joinAs, serverFull, type QueueHarness } from '../../../support/fake-queue-ports'

let harness: QueueHarness

beforeEach(() => {
  harness = createQueueHarness()
  harness.service.setEnabled(true)
  serverFull(harness)
})

function lastCard(shows: ReturnType<ReturnType<typeof joinAs>['deferral']['shows']>): WaitingCard | null | undefined {
  return shows.at(-1)?.card
}

describe('waiting message: the card formed by the application (task 11)', () => {
  it('gives the text of milestone 5 and a card with every text translated by the application', () => {
    joinAs(harness, 1, { priorities: ['staff'] })
    const vip = joinAs(harness, 2, { priorities: ['vip'] })
    harness.config.extra = 'Join our chat.'
    harness.clock.advance(260_000)
    harness.ticker.fire()
    const shown = vip.deferral.shows().at(-1)
    expect(decodeText(shown?.text)).toEqual({ key: 'queue.position', params: { position: 2, total: 2, level: 'vip', waitedMs: 260_000, extra: 'Join our chat.' } })
    expect(shown?.card).toEqual({
      title: echoTranslate('queue.cardTitle'),
      rank: echoTranslate('queue.cardRank', { position: 2 }),
      ofTotal: echoTranslate('queue.cardOfTotal', { total: 2 }),
      place: 2,
      total: 2,
      levelLabel: echoTranslate('queue.cardLevelLabel'),
      level: 'vip',
      waitedLabel: echoTranslate('queue.cardWaitedLabel'),
      waited: echoTranslate('queue.cardWaited', { waitedMs: 260_000 }),
      extra: 'Join our chat.',
      link: null,
    })
  })

  it('leaves the level empty for a player without a level', () => {
    expect(lastCard(joinAs(harness, 1).deferral.shows())?.level).toBe('')
  })

  it('adds the link of the config with its label', () => {
    harness.config.link = 'https://example.invalid/join'
    harness.config.linkLabel = 'Our chat'
    expect(lastCard(joinAs(harness, 1).deferral.shows())?.link).toEqual({ label: 'Our chat', url: 'https://example.invalid/join' })
  })

  it('uses the default label of the application when the config has none', () => {
    harness.config.link = 'https://example.invalid/join'
    expect(lastCard(joinAs(harness, 1).deferral.shows())?.link).toEqual({ label: echoTranslate('queue.cardLinkDefault'), url: 'https://example.invalid/join' })
  })

  it('gives no card when the card is turned off, and the same text', () => {
    harness.config.cardOn = false
    const shown = joinAs(harness, 1).deferral.shows()
    expect(shown.map((call) => call.card)).toEqual([null])
    expect(decodeText(shown[0]?.text)).toEqual({ key: 'queue.position', params: { position: 1, total: 1, level: '', waitedMs: 0, extra: '' } })
  })

  it('follows the switch at the next tick', () => {
    const { deferral } = joinAs(harness, 1)
    harness.config.cardOn = false
    harness.ticker.fire()
    expect(deferral.shows().map((call) => call.card === null)).toEqual([false, true])
  })
})

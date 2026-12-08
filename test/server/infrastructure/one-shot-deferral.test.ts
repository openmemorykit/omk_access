import { createManualClock } from '@openmemorykit/core/testing'
import { describe, expect, it } from 'vitest'
import type { WaitingCard, WaitingMessage } from '../../../src/server/application/queue/ports'
import { CARD_FAILED_LINE, createCardOutput, createOneShotDeferral, SECOND_DONE_LINE, type CardOutput } from '../../../src/server/infrastructure/one-shot-deferral'
import english from '../../../locales/en.json'
import { FakeFivemDeferrals, FivemCallKind } from '../../support/fake-fivem-connection'

const RENDERED = '{"type":"AdaptiveCard"}'
const ONE_MINUTE_MS = 60_000

const CARD: WaitingCard = {
  title: 'Queue', rank: '3rd', ofTotal: 'of 12', place: 3, total: 12, levelLabel: 'Priority', level: 'vip',
  waitedLabel: 'Waited', waited: '4 min 20 s', extra: 'Join our chat.', link: null,
}
const WITH_CARD: WaitingMessage = { text: 'Queue: you are 3rd of 12.', card: CARD }
const TEXT_ONLY: WaitingMessage = { text: 'Queue: you are 3rd of 12.', card: null }

interface OneShot {
  readonly deferrals: FakeFivemDeferrals
  readonly lines: string[]
  readonly rendered: WaitingCard[]
  readonly deferral: ReturnType<typeof createOneShotDeferral>
}

function oneShot(allowsFailureLine: () => boolean = () => true): OneShot {
  const deferrals = new FakeFivemDeferrals()
  const lines: string[] = []
  const rendered: WaitingCard[] = []
  const cards: CardOutput = { render: (card) => { rendered.push(card); return RENDERED }, allowsFailureLine, failureLine: () => CARD_FAILED_LINE }
  return { deferrals, lines, rendered, deferral: createOneShotDeferral(deferrals, (line) => lines.push(line), cards) }
}

describe('one-shot deferral (I1)', () => {
  it('passes updates to FiveM until the connection is finished', () => {
    const { deferrals, deferral } = oneShot()
    deferral.update('Checking')
    deferral.update('Queue: 3 of 4')
    expect(deferrals.calls).toEqual([
      { kind: FivemCallKind.Update, args: ['Checking'] },
      { kind: FivemCallKind.Update, args: ['Queue: 3 of 4'] },
    ])
  })

  it('passes done without any argument when there is no refusal', () => {
    const { deferrals, deferral } = oneShot()
    deferral.done()
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Done, args: [] }])
  })

  it('passes the refusal text with done', () => {
    const { deferrals, deferral } = oneShot()
    deferral.done('Refused')
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Done, args: ['Refused'] }])
  })

  it('is settled from the first done on, not before', () => {
    const { deferral } = oneShot()
    deferral.update('Checking')
    expect(deferral.settled()).toBe(false)
    deferral.done()
    expect(deferral.settled()).toBe(true)
  })

  it('lets only the first done reach FiveM, and writes one line for the second', () => {
    const { deferrals, lines, deferral } = oneShot()
    deferral.done()
    deferral.done('Too late')
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [] }])
    expect(lines).toEqual([SECOND_DONE_LINE])
    expect(SECOND_DONE_LINE).toBe(english['gate.secondDone'])
  })

  it('ignores an update after done, without a line', () => {
    const { deferrals, lines, deferral } = oneShot()
    deferral.done('Refused')
    deferral.update('Queue: 1 of 1')
    expect(deferrals.updates()).toEqual([])
    expect(lines).toEqual([])
  })

  it('is settled even when FiveM throws on done, so nothing answers twice', () => {
    const deferrals = new FakeFivemDeferrals()
    deferrals.done = () => { throw new Error('connection closed') }
    const deferral = createOneShotDeferral(deferrals, () => undefined, createCardOutput(createManualClock()))
    expect(() => deferral.done()).toThrow('connection closed')
    expect(deferral.settled()).toBe(true)
  })
})

describe('one-shot deferral: the connection card (task 11)', () => {
  it('presents the rendered card when the message carries one', () => {
    const { deferrals, rendered, deferral } = oneShot()
    deferral.show(WITH_CARD)
    expect(rendered).toEqual([CARD])
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Card, args: [RENDERED] }])
  })

  it('passes the text of milestone 5 with update when the card is off', () => {
    const { deferrals, rendered, deferral } = oneShot()
    deferral.show(TEXT_ONLY)
    expect(rendered).toEqual([])
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Update, args: [TEXT_ONLY.text] }])
  })

  it('falls back to the text at once, with one line, when presentCard throws', () => {
    const { deferrals, lines, deferral } = oneShot()
    deferrals.failingCards = true
    deferral.show(WITH_CARD)
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Card, args: [RENDERED] }, { kind: FivemCallKind.Update, args: [WITH_CARD.text] }])
    expect(lines).toEqual([CARD_FAILED_LINE])
    expect(CARD_FAILED_LINE).toBe(english['queue.cardFailed'])
  })

  it('keeps that player on the text until the end of the wait, without another line', () => {
    const { deferrals, lines, deferral } = oneShot()
    deferrals.failingCards = true
    deferral.show(WITH_CARD)
    deferrals.failingCards = false
    deferral.show(WITH_CARD)
    deferral.show(WITH_CARD)
    expect(deferrals.cards()).toHaveLength(1)
    expect(deferrals.updates().map((call) => call.args)).toEqual([[WITH_CARD.text], [WITH_CARD.text], [WITH_CARD.text]])
    expect(lines).toEqual([CARD_FAILED_LINE])
  })

  it('falls back to the text when the card cannot be rendered', () => {
    const deferrals = new FakeFivemDeferrals()
    const lines: string[] = []
    const cards: CardOutput = { render: () => { throw new Error('render broken') }, allowsFailureLine: () => true, failureLine: () => CARD_FAILED_LINE }
    createOneShotDeferral(deferrals, (line) => lines.push(line), cards).show(WITH_CARD)
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Update, args: [WITH_CARD.text] }])
    expect(lines).toEqual([CARD_FAILED_LINE])
  })

  it('writes no line when the limiter refuses it, and still falls back', () => {
    const { deferrals, lines, deferral } = oneShot(() => false)
    deferrals.failingCards = true
    deferral.show(WITH_CARD)
    expect(deferrals.updates()).toHaveLength(1)
    expect(lines).toEqual([])
  })

  it('lets the error of the fallback update reach the queue, which then refuses the player', () => {
    const { deferrals, deferral } = oneShot()
    deferrals.failingCards = true
    deferrals.update = () => { throw new Error('connection closed') }
    expect(() => deferral.show(WITH_CARD)).toThrow('connection closed')
  })

  it('ignores a show after done, without a line', () => {
    const { deferrals, lines, deferral } = oneShot()
    deferral.done()
    deferral.show(WITH_CARD)
    deferral.show(TEXT_ONLY)
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Done, args: [] }])
    expect(lines).toEqual([])
  })

  it('stays single on done after a card', () => {
    const { deferrals, lines, deferral } = oneShot()
    deferral.show(WITH_CARD)
    deferral.done()
    deferral.done('Too late')
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [] }])
    expect(lines).toEqual([SECOND_DONE_LINE])
  })
})

const TRANSLATED_FAILURE = 'La carte a échoué.'

describe('createCardOutput', () => {
  it('renders the real Adaptive Card', () => {
    const json = createCardOutput(createManualClock()).render(CARD)
    expect(JSON.parse(json)).toMatchObject({ type: 'AdaptiveCard', version: '1.0' })
    expect(json).toContain('3rd')
  })

  it('allows one failure line a minute for every player together', () => {
    const clock = createManualClock(1_764_000_000_000)
    const cards = createCardOutput(clock)
    const first = new FakeFivemDeferrals()
    const second = new FakeFivemDeferrals()
    const lines: string[] = []
    first.failingCards = true
    second.failingCards = true
    createOneShotDeferral(first, (line) => lines.push(line), cards).show(WITH_CARD)
    createOneShotDeferral(second, (line) => lines.push(line), cards).show(WITH_CARD)
    expect(lines).toEqual([CARD_FAILED_LINE])
    clock.advance(ONE_MINUTE_MS)
    const third = new FakeFivemDeferrals()
    third.failingCards = true
    createOneShotDeferral(third, (line) => lines.push(line), cards).show(WITH_CARD)
    expect(lines).toEqual([CARD_FAILED_LINE, CARD_FAILED_LINE])
  })

  it('writes the translated failure line', () => {
    const cards = createCardOutput(createManualClock(), () => TRANSLATED_FAILURE)
    expect(cards.failureLine()).toBe(TRANSLATED_FAILURE)
  })

  it('falls back to the English failure line when the translation throws', () => {
    const cards = createCardOutput(createManualClock(), () => { throw new Error('locale broken') })
    expect(cards.failureLine()).toBe(CARD_FAILED_LINE)
  })
})

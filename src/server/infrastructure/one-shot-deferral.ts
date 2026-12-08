import { createOperationLimiter } from '@openmemorykit/core/shared'
import english from '../../../locales/en.json'
import type { Clock } from '../application/ports'
import type { WaitingCard, WaitingDeferral } from '../application/queue/ports'
import { renderWaitingCard } from './waiting-card'

export interface ConnectionDeferrals {
  defer(): void
  update(message: string): void
  presentCard(card: string): void
  done(failureReason?: string): void
}

export interface OneShotDeferral extends WaitingDeferral {
  update(text: string): void
  settled(): boolean
}

export interface CardOutput {
  readonly render: (card: WaitingCard) => string
  readonly allowsFailureLine: () => boolean
  readonly failureLine: () => string
}

export const SECOND_DONE_LINE = english['gate.secondDone']
export const CARD_FAILED_LINE = english['queue.cardFailed']
const CARD_FAILED_OPERATION = 'queue.cardFailed'

export function createCardOutput(clock: Clock, translatedFailureLine: () => string = () => CARD_FAILED_LINE): CardOutput {
  const allowsLine = createOperationLimiter(clock)
  return {
    render: renderWaitingCard,
    allowsFailureLine: () => allowsLine(CARD_FAILED_OPERATION),
    failureLine: () => englishIfUnreadable(translatedFailureLine),
  }
}

function englishIfUnreadable(translatedFailureLine: () => string): string {
  try {
    return translatedFailureLine()
  } catch {
    return CARD_FAILED_LINE
  }
}

function presentCard(deferrals: ConnectionDeferrals, cards: CardOutput, card: WaitingCard, print: (line: string) => void): boolean {
  try {
    deferrals.presentCard(cards.render(card))
    return true
  } catch {
    if (cards.allowsFailureLine()) print(cards.failureLine())
    return false
  }
}

export function createOneShotDeferral(deferrals: ConnectionDeferrals, print: (line: string) => void, cards: CardOutput): OneShotDeferral {
  let finished = false
  let textOnlySinceACardFailed = false
  return {
    update(text) {
      if (!finished) deferrals.update(text)
    },
    show(message) {
      if (finished) return
      const card = textOnlySinceACardFailed ? null : message.card
      if (card !== null && presentCard(deferrals, cards, card, print)) return
      if (card !== null) textOnlySinceACardFailed = true
      deferrals.update(message.text)
    },
    done(refusal?: string) {
      if (finished) {
        print(SECOND_DONE_LINE)
        return
      }
      finished = true
      if (refusal === undefined) deferrals.done()
      else deferrals.done(refusal)
    },
    settled: () => finished,
  }
}

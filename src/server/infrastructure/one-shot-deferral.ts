import english from '../../../locales/en.json'
import type { WaitingDeferral } from '../application/queue/ports'

export interface ConnectionDeferrals {
  defer(): void
  update(message: string): void
  done(failureReason?: string): void
}

export interface OneShotDeferral extends WaitingDeferral {
  settled(): boolean
}

export const SECOND_DONE_LINE = english['gate.secondDone']

export function createOneShotDeferral(deferrals: ConnectionDeferrals, print: (line: string) => void): OneShotDeferral {
  let finished = false
  return {
    update(text) {
      if (!finished) deferrals.update(text)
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

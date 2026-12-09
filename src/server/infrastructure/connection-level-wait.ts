import english from '../../../locales/en.json'
import type { ConnectingGroupLookup } from '../application/connecting-group-lookup'
import { finishDeferral } from '../application/queue/deferral-calls'
import type { OneShotDeferral } from './one-shot-deferral'

export interface WaitingConnection {
  readonly source: number
  readonly deferral: OneShotDeferral
}

export interface LevelWaitSteps {
  readonly report: (error: unknown) => void
  readonly join: () => void
}

export interface LevelWait {
  joinAfterLevels(groups: ConnectingGroupLookup, connection: WaitingConnection, steps: LevelWaitSteps): void
  finishAll(stopText: () => string): void
}

export function createLevelWait(): LevelWait {
  const waiting = new Set<OneShotDeferral>()
  const releaseIfStillOpen = (deferral: OneShotDeferral): boolean => waiting.delete(deferral) && !deferral.settled()
  return {
    joinAfterLevels(groups, { source, deferral }, { report, join }) {
      const lookup = startLookup(groups, source, report)
      if (lookup === null) {
        join()
        return
      }
      waiting.add(deferral)
      void lookup.catch(report).catch(() => undefined).then(() => {
        if (releaseIfStillOpen(deferral)) join()
      })
    },
    finishAll(stopText) {
      const stillWaiting = [...waiting]
      waiting.clear()
      const text = englishIfUnreadable(stopText)
      stillWaiting.filter((deferral) => !deferral.settled()).forEach((deferral) => { finishDeferral(deferral, text) })
    },
  }
}

function reportedSafely(report: (error: unknown) => void, error: unknown): void {
  try {
    report(error)
  } catch {
    return
  }
}

function startLookup(groups: ConnectingGroupLookup, source: number, report: (error: unknown) => void): Promise<void> | null {
  try {
    groups.forget(source)
    return groups.wanted() ? groups.lookUp(source) : null
  } catch (error) {
    reportedSafely(report, error)
    return null
  }
}

function englishIfUnreadable(stopText: () => string): string {
  try {
    return stopText()
  } catch {
    return english['queue.restarted']
  }
}

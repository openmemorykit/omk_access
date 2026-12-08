import type { ConnectingGroupLookup } from '../application/connecting-group-lookup'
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
  finishAll(text: string): void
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
      void lookup.catch(report).then(() => {
        if (releaseIfStillOpen(deferral)) join()
      })
    },
    finishAll(text) {
      const stillWaiting = [...waiting]
      waiting.clear()
      stillWaiting.filter((deferral) => !deferral.settled()).forEach((deferral) => { deferral.done(text) })
    },
  }
}

function startLookup(groups: ConnectingGroupLookup, source: number, report: (error: unknown) => void): Promise<void> | null {
  try {
    groups.forget(source)
    return groups.wanted() ? groups.lookUp(source) : null
  } catch (error) {
    report(error)
    return null
  }
}

import type { ConnectingGroupLookup, OriginLevelLookup } from './connecting-group-lookup'
import type { ConnectingGroups, LevelOrigin } from './connecting-groups'
import type { Timer } from './ports'

export const CONNECTING_LEVEL_WAIT_MS = 2000

export interface ConnectingLevelPorts {
  readonly groups: ConnectingGroups
  readonly timer: Timer
  readonly queueEnabled: () => boolean
  readonly origins: readonly OriginLevelLookup[]
}

interface FoundLevel {
  readonly origin: LevelOrigin
  readonly level: string
}

function waitAtMost(timer: Timer, milliseconds: number, work: Promise<unknown>): Promise<void> {
  return new Promise((resolve) => {
    const cancel = timer.after(milliseconds, resolve)
    void work.then(() => {
      cancel()
      resolve()
    })
  })
}

async function lookUpEveryOrigin(ports: ConnectingLevelPorts, source: number): Promise<void> {
  ports.groups.forget(source)
  const found: FoundLevel[] = []
  const failures: unknown[] = []
  const lookups = ports.origins.filter((origin) => origin.wanted()).map((origin) => origin.levelOf(source).then(
    (level) => { if (level !== null) found.push({ origin: origin.origin, level }) },
    (error: unknown) => { failures.push(error) },
  ))
  await waitAtMost(ports.timer, CONNECTING_LEVEL_WAIT_MS, Promise.all(lookups))
  const foundInTime = [...found]
  foundInTime.forEach(({ origin, level }) => { ports.groups.remember(source, origin, level) })
  if (failures.length > 0) throw failures[0]
}

export function createConnectingLevelLookup(ports: ConnectingLevelPorts): ConnectingGroupLookup {
  return {
    wanted: () => ports.queueEnabled() && ports.origins.some((origin) => origin.wanted()),
    lookUp: (source) => lookUpEveryOrigin(ports, source),
    forget: (source) => { ports.groups.forget(source) },
  }
}

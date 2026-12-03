import { DEFAULT_SETTINGS, hasLevel } from '../domain/player-record'
import type { AccessContext } from './access-memory'
import { closeDecisionLines } from './decision-lines'
import { StorageStatus, type StatusView } from './ports'

export function accessStatus(context: AccessContext): StatusView {
  const { config, clock } = context.ports
  closeDecisionLines(context, clock.now())
  const state = context.memory.loaded()
  const records = [...(state?.records.values() ?? [])]
  const settings = state?.settings ?? DEFAULT_SETTINGS
  return {
    whitelistEnabled: settings.whitelistEnabled,
    total: records.filter((record) => record.allowed).length,
    prioritized: records.filter(hasLevel).length,
    acceptedKinds: config.acceptedKinds(),
    levels: config.priorityLevels(),
    storage: state === null ? StorageStatus.Unavailable : StorageStatus.Ready,
    lastDecisions: context.memory.lastDecisions(),
    pendingWrites: context.ports.writeBacklog.pendingWrites(),
  }
}

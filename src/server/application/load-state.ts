import { DEFAULT_SETTINGS, StateKind, UNAVAILABLE_STATE, loadedState, type StoredState } from '../domain/player-record'
import type { AccessPorts } from './ports'

function readStoredState(ports: AccessPorts): StoredState {
  try {
    const stored = ports.repository.load()
    return loadedState(stored.settings ?? DEFAULT_SETTINGS, stored.records)
  } catch (error) {
    ports.log.storageFailure(error)
    return UNAVAILABLE_STATE
  }
}

export function loadState(ports: AccessPorts): StoredState {
  const state = readStoredState(ports)
  ports.queueSwitch.apply(state.kind === StateKind.Loaded && state.settings.queueEnabled)
  return state
}

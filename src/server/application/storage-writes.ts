import { isKept, type AccessSettings, type LoadedState, type PlayerRecord } from '../domain/player-record'
import type { AccessContext } from './access-memory'

function written(context: AccessContext, write: () => void): boolean {
  try {
    write()
    return true
  } catch (error) {
    context.ports.log.storageFailure(error)
    return false
  }
}

function withRecord(state: LoadedState, record: PlayerRecord): LoadedState {
  return { ...state, records: new Map(state.records).set(record.identifier, record) }
}

function withoutRecord(state: LoadedState, identifier: string): LoadedState {
  const records = new Map(state.records)
  records.delete(identifier)
  return { ...state, records }
}

export function storeRecord(context: AccessContext, state: LoadedState, record: PlayerRecord): boolean {
  if (!written(context, () => context.ports.repository.saveRecord(record))) return false
  context.memory.replaceState(withRecord(state, record))
  return true
}

export function eraseRecord(context: AccessContext, state: LoadedState, identifier: string): boolean {
  if (!written(context, () => context.ports.repository.deleteRecord(identifier))) return false
  context.memory.replaceState(withoutRecord(state, identifier))
  return true
}

export function storeSettings(context: AccessContext, state: LoadedState, settings: AccessSettings): boolean {
  if (!written(context, () => context.ports.repository.saveSettings(settings))) return false
  context.memory.replaceState({ ...state, settings })
  return true
}

export function storeOrEraseRecord(context: AccessContext, state: LoadedState, record: PlayerRecord): boolean {
  return isKept(record) ? storeRecord(context, state, record) : eraseRecord(context, state, record.identifier)
}

import type { ConvarChangeWatch } from '../application/ports'

const ANY_CONVAR = '*'
const MISSING_LISTENER = 'AddConvarChangeListener is unavailable'

export function createFivemConvarChanges(): ConvarChangeWatch {
  return {
    onChange(listener) {
      if (typeof AddConvarChangeListener !== 'function') throw new Error(MISSING_LISTENER)
      AddConvarChangeListener(ANY_CONVAR, (convar: string) => { listener(convar) })
    },
  }
}

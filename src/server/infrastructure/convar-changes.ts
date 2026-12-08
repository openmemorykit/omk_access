import type { ConvarChangeWatch } from '../application/ports'

export const MISSING_LISTENER = 'AddConvarChangeListener is unavailable'
const NATIVE_NAME_SEPARATOR = ' '

export function createFivemConvarChanges(): ConvarChangeWatch {
  return {
    onChange(convars, listener) {
      if (typeof AddConvarChangeListener !== 'function') throw new Error(MISSING_LISTENER)
      const watched = new Set(convars.map((convar) => convar.toLowerCase()))
      AddConvarChangeListener(convars.join(NATIVE_NAME_SEPARATOR), (convar: string) => {
        if (watched.has(convar.toLowerCase())) listener(convar)
      })
    },
  }
}

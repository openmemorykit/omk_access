import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFivemConvarChanges, MISSING_LISTENER } from '../../../src/server/infrastructure/convar-changes'

type NativeListener = (convar: string) => void

const FIRST_CONVAR = 'omk_access_admin_groups'
const SECOND_CONVAR = 'omk_access_other'
const CHANGED_CONVAR = 'sv_hostname'
const NATIVE_NAME = 'AddConvarChangeListener'

const nativeHost = globalThis as unknown as Record<string, unknown>

afterEach(() => { Reflect.deleteProperty(nativeHost, NATIVE_NAME) })

describe('the FiveM convar change adapter', () => {
  it('hands the native every watched name, separated by a space', () => {
    const native = vi.fn()
    nativeHost[NATIVE_NAME] = native
    createFivemConvarChanges().onChange([FIRST_CONVAR, SECOND_CONVAR], () => undefined)
    expect(native).toHaveBeenCalledWith(`${FIRST_CONVAR} ${SECOND_CONVAR}`, expect.any(Function))
  })

  it('relays the name of the changed convar to the listener', () => {
    let nativeListener: NativeListener = () => undefined
    nativeHost[NATIVE_NAME] = (_filter: string, listener: NativeListener) => { nativeListener = listener }
    const heard: string[] = []
    createFivemConvarChanges().onChange([FIRST_CONVAR], (convar) => { heard.push(convar) })
    nativeListener(FIRST_CONVAR)
    expect(heard).toEqual([FIRST_CONVAR])
  })

  it('drops a name that is not watched, whatever its case', () => {
    let nativeListener: NativeListener = () => undefined
    nativeHost[NATIVE_NAME] = (_filter: string, listener: NativeListener) => { nativeListener = listener }
    const heard: string[] = []
    createFivemConvarChanges().onChange([FIRST_CONVAR], (convar) => { heard.push(convar) })
    nativeListener(CHANGED_CONVAR)
    nativeListener(FIRST_CONVAR.toUpperCase())
    expect(heard).toEqual([FIRST_CONVAR.toUpperCase()])
  })

  it('throws when the native is missing', () => {
    expect(() => { createFivemConvarChanges().onChange([FIRST_CONVAR], () => undefined) }).toThrow(MISSING_LISTENER)
  })
})

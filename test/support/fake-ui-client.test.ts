import { CALL_DONE, CallStatus, ContractErrorCode, refusedCall, type CallResult } from '@openmemorykit/ui/contract'
import { describe, expect, it, vi } from 'vitest'
import { createFakeUiClient } from './fake-ui-client'

const OCCUPIED: CallResult = refusedCall([{ path: '', code: ContractErrorCode.Occupied }])

describe('the fake UiClient', () => {
  it('answers Done to every call by default', () => {
    const ui = createFakeUiClient()
    expect(ui.removeRadialEntry('access.main')).toBe(CALL_DONE)
    expect(ui.version()).toBeNull()
  })

  it('plays the refusal scripted for a call name, and only for that name', () => {
    const ui = createFakeUiClient()
    ui.resultByCallName.set('removeRadialEntry', OCCUPIED)
    expect(ui.removeRadialEntry('access.main').status).toBe(CallStatus.Refused)
    expect(ui.closePanel('access.main')).toBe(CALL_DONE)
  })

  it('answers the scripted kit version', () => {
    const ui = createFakeUiClient()
    ui.versionAnswer = { kit: '0.4.0', contract: [1] }
    expect(ui.version()).toEqual({ kit: '0.4.0', contract: [1] })
  })

  it('runs the handler of a prompt at each completion until hidePrompt, like the real SDK', () => {
    const ui = createFakeUiClient()
    const onComplete = vi.fn()
    ui.showPrompt({ version: 1, id: 'access.prompt', label: 'Hold', mode: 'hold' }, onComplete)
    ui.completePrompt('access.prompt')
    ui.completePrompt('access.prompt')
    expect(onComplete).toHaveBeenCalledTimes(2)
    ui.hidePrompt('access.prompt')
    expect(() => ui.completePrompt('access.prompt')).toThrow()
  })
})

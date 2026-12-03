import { describe, expect, it } from 'vitest'
import { callDeferral, finishDeferral } from '../../../../src/server/application/queue/deferral-calls'
import { DeferralCallKind, FakeDeferral } from '../../../support/fake-queue-ports'

describe('deferral calls', () => {
  it('reports whether the call went through', () => {
    expect(callDeferral(() => undefined)).toBe(true)
    expect(callDeferral(() => { throw new Error('connection closed') })).toBe(false)
  })

  it('ends a connection with done() without text, or done(refusal) with one', () => {
    const entering = new FakeDeferral()
    const refused = new FakeDeferral()
    finishDeferral(entering)
    finishDeferral(refused, 'refusal')
    expect(entering.calls).toEqual([{ kind: DeferralCallKind.Done, text: undefined, argumentCount: 0 }])
    expect(refused.calls).toEqual([{ kind: DeferralCallKind.Done, text: 'refusal', argumentCount: 1 }])
  })

  it('does nothing without a held deferral and swallows a throwing done', () => {
    const closed = new FakeDeferral()
    closed.failing = true
    expect(() => { finishDeferral(undefined) }).not.toThrow()
    expect(() => { finishDeferral(closed, 'refusal') }).not.toThrow()
  })
})

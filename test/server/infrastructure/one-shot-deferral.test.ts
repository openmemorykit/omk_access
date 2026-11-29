import { describe, expect, it } from 'vitest'
import { createOneShotDeferral, SECOND_DONE_LINE } from '../../../src/server/infrastructure/one-shot-deferral'
import english from '../../../locales/en.json'
import { FakeFivemDeferrals, FivemCallKind } from '../../support/fake-fivem-connection'

function oneShot(): { deferrals: FakeFivemDeferrals, lines: string[], deferral: ReturnType<typeof createOneShotDeferral> } {
  const deferrals = new FakeFivemDeferrals()
  const lines: string[] = []
  return { deferrals, lines, deferral: createOneShotDeferral(deferrals, (line) => lines.push(line)) }
}

describe('one-shot deferral (I1)', () => {
  it('passes updates to FiveM until the connection is finished', () => {
    const { deferrals, deferral } = oneShot()
    deferral.update('Checking')
    deferral.update('Queue: 3 of 4')
    expect(deferrals.calls).toEqual([
      { kind: FivemCallKind.Update, args: ['Checking'] },
      { kind: FivemCallKind.Update, args: ['Queue: 3 of 4'] },
    ])
  })

  it('passes done without any argument when there is no refusal', () => {
    const { deferrals, deferral } = oneShot()
    deferral.done()
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Done, args: [] }])
  })

  it('passes the refusal text with done', () => {
    const { deferrals, deferral } = oneShot()
    deferral.done('Refused')
    expect(deferrals.calls).toEqual([{ kind: FivemCallKind.Done, args: ['Refused'] }])
  })

  it('is settled from the first done on, not before', () => {
    const { deferral } = oneShot()
    deferral.update('Checking')
    expect(deferral.settled()).toBe(false)
    deferral.done()
    expect(deferral.settled()).toBe(true)
  })

  it('lets only the first done reach FiveM, and writes one line for the second', () => {
    const { deferrals, lines, deferral } = oneShot()
    deferral.done()
    deferral.done('Too late')
    expect(deferrals.dones()).toEqual([{ kind: FivemCallKind.Done, args: [] }])
    expect(lines).toEqual([SECOND_DONE_LINE])
    expect(SECOND_DONE_LINE).toBe(english['gate.secondDone'])
  })

  it('ignores an update after done, without a line', () => {
    const { deferrals, lines, deferral } = oneShot()
    deferral.done('Refused')
    deferral.update('Queue: 1 of 1')
    expect(deferrals.updates()).toEqual([])
    expect(lines).toEqual([])
  })

  it('is settled even when FiveM throws on done, so nothing answers twice', () => {
    const deferrals = new FakeFivemDeferrals()
    deferrals.done = () => { throw new Error('connection closed') }
    const deferral = createOneShotDeferral(deferrals, () => undefined)
    expect(() => deferral.done()).toThrow('connection closed')
    expect(deferral.settled()).toBe(true)
  })
})

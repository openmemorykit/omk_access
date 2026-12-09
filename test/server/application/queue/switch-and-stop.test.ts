import { beforeEach, describe, expect, it } from 'vitest'
import { QueueJoinKind } from '../../../../src/server/domain/queue/join'
import { DeferralCallKind, createQueueHarness, decodeText, joinAs, serverFull, type JoinedPlayer, type QueueHarness } from '../../../support/fake-queue-ports'

let harness: QueueHarness
let players: readonly JoinedPlayer[]

beforeEach(() => {
  harness = createQueueHarness()
  harness.service.setEnabled(true)
  serverFull(harness)
  players = [1, 2, 3].map((source) => joinAs(harness, source))
})

describe('switching the queue off', () => {
  it('lets every waiting player in with done() and no refusal, then empties the state', () => {
    harness.service.setEnabled(false)
    players.forEach(({ deferral }) => {
      expect(deferral.dones()).toEqual([{ kind: DeferralCallKind.Done, text: undefined, argumentCount: 0 }])
    })
    expect(harness.service.status()).toMatchObject({ enabled: false, waiting: 0, admitting: 0 })
    harness.ticker.fire()
    players.forEach(({ deferral }) => {
      expect(deferral.calls).toHaveLength(2)
    })
  })

  it('drops the held admissions too', () => {
    harness.capacity.maxClientsValue = 2
    harness.ticker.fire()
    harness.service.setEnabled(false)
    expect(harness.service.status()).toMatchObject({ admitting: 0, occupied: 1 })
  })

  it('ignores switching on a running queue', () => {
    harness.service.setEnabled(true)
    expect(harness.service.status().waiting).toBe(3)
  })
})

describe('stopping the resource (D22)', () => {
  it('sends queue.restarted to every waiting player, empties the state and logs restarted(3)', () => {
    harness.service.stop()
    players.forEach(({ deferral }) => {
      expect(deferral.dones().map((call) => decodeText(call.text).key)).toEqual(['queue.restarted'])
    })
    expect(harness.service.status()).toMatchObject({ waiting: 0, admitting: 0 })
    expect(harness.log.lines.slice(players.length)).toEqual([['restarted', 3]])
  })

  it('reaches every waiting player even when one deferral throws', () => {
    const [first] = players as [JoinedPlayer]
    first.deferral.failing = true
    harness.service.stop()
    expect(players.map(({ deferral }) => deferral.dones().length)).toEqual([1, 1, 1])
  })

  it('still reaches every waiting player, with the unavailable text, when queue.restarted cannot be formed (t12 rereview)', () => {
    harness.failingTexts.add('queue.restarted')
    expect(() => { harness.service.stop() }).not.toThrow()
    players.forEach(({ deferral }) => {
      expect(deferral.dones().map((call) => call.text)).toEqual(['refusal:unavailable'])
    })
    expect(harness.log.lines.slice(players.length)).toEqual([['restarted', 3]])
  })

  it('holds no new deferral after the stop', () => {
    harness.service.stop()
    const late = joinAs(harness, 9)
    expect(late.result).toEqual({ kind: QueueJoinKind.Enter })
    expect(late.deferral.dones()).toHaveLength(1)
  })
})

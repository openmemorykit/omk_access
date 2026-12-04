import { beforeEach, describe, expect, it } from 'vitest'
import { ADMITTING_HOLD_MS, QUEUE_UPDATE_MS } from '../../../../src/shared'
import { QueueMemory } from '../../../../src/server/application/queue/queue-memory'
import { tickQueue } from '../../../../src/server/application/queue/tick-queue'
import { EMPTY_QUEUE_STATE } from '../../../../src/server/domain/queue/queue-state'
import { LICENSE_IDENTIFIER } from '../../../support/shared-fixtures'
import { DeferralCallKind, FakeDeferral, aWaitingPlayer, createQueueHarness, decodeText, echoTranslate, joinAs, serverFull, type QueueHarness } from '../../../support/fake-queue-ports'

let harness: QueueHarness

beforeEach(() => {
  harness = createQueueHarness()
  harness.service.setEnabled(true)
})

describe('ticker', () => {
  it('registers onTick every QUEUE_UPDATE_MS at creation', () => {
    expect(harness.ticker.intervalMs).toBe(QUEUE_UPDATE_MS)
    serverFull(harness)
    const { deferral } = joinAs(harness, 1)
    harness.ticker.fire()
    expect(deferral.shows()).toHaveLength(2)
    harness.service.onTick()
    expect(deferral.shows()).toHaveLength(3)
  })

  it('does nothing while the queue is switched off', () => {
    const off = createQueueHarness()
    off.ticker.fire()
    expect(off.recheck.checked).toEqual([])
  })
})

describe('held places (D19)', () => {
  it('counts an admitted player for a place until the hold runs out, then gives it to the next', () => {
    harness.capacity.maxClientsValue = 1
    joinAs(harness, 1)
    const next = joinAs(harness, 2)
    harness.clock.advance(ADMITTING_HOLD_MS)
    harness.ticker.fire()
    expect(next.deferral.dones()).toEqual([])
    harness.clock.advance(1)
    harness.ticker.fire()
    expect(next.deferral.dones()).toHaveLength(1)
  })

  it('gives back the place of a loaded temporary source at the next tick', () => {
    harness.capacity.maxClientsValue = 1
    joinAs(harness, 1)
    const next = joinAs(harness, 2)
    harness.service.playerJoined(1)
    expect(harness.service.status().admitting).toBe(0)
    harness.ticker.fire()
    expect(next.deferral.dones()).toHaveLength(1)
  })

  it('ignores the arrival of an unknown source', () => {
    harness.capacity.maxClientsValue = 1
    joinAs(harness, 1)
    joinAs(harness, 2)
    harness.service.playerJoined(42)
    expect(harness.service.status()).toMatchObject({ waiting: 1, admitting: 1 })
  })
})

describe('departed sources (D23)', () => {
  beforeEach(() => {
    serverFull(harness)
  })

  it('removes a source that stopped connecting, without any call on its deferral', () => {
    joinAs(harness, 1)
    const gone = joinAs(harness, 2)
    const last = joinAs(harness, 3)
    harness.capacity.departed.add(2)
    harness.ticker.fire()
    expect(gone.deferral.calls).toHaveLength(1)
    expect(decodeText(last.deferral.shows()[1]?.text).params).toMatchObject({ position: 2, total: 2 })
    expect(harness.service.view(1).waiting.map((entry) => entry.playerName)).toEqual(['Player1', 'Player3'])
  })

  it('refuses as unavailable a player whose show throws, once, and still shows the others', () => {
    const first = joinAs(harness, 1)
    const broken = joinAs(harness, 2)
    const last = joinAs(harness, 3)
    broken.deferral.failingShows = true
    harness.ticker.fire()
    harness.ticker.fire()
    expect(broken.deferral.dones()).toEqual([{ kind: DeferralCallKind.Done, text: 'refusal:unavailable', argumentCount: 1 }])
    expect(broken.deferral.shows()).toHaveLength(2)
    expect(first.deferral.shows()).toHaveLength(3)
    expect(decodeText(last.deferral.shows()[2]?.text).params).toMatchObject({ position: 2, total: 2 })
  })

  it('gives back the place of an admitted player whose done throws', () => {
    serverFull(harness)
    const failing = joinAs(harness, 1)
    failing.deferral.failing = true
    harness.capacity.presentPlayersValue = 0
    harness.ticker.fire()
    expect(failing.deferral.dones()).toHaveLength(1)
    expect(harness.service.status()).toMatchObject({ waiting: 0, admitting: 0 })
  })

})

describe('a waiting source whose deferral is no longer held', () => {
  it('leaves the queue at the tick without any call, and the others keep their place', () => {
    const { capacity, clock, ticker, config, recheck, log, priorities } = harness
    capacity.fill(1)
    const memory = new QueueMemory()
    memory.switchTo(true)
    const stillHeld = new FakeDeferral()
    memory.holdDeferral(2, stillHeld)
    memory.replaceState({ ...EMPTY_QUEUE_STATE, waiting: [aWaitingPlayer({ source: 1 }), aWaitingPlayer({ source: 2 })] })
    tickQueue({ ports: { capacity, clock, ticker, config, recheck, log, translate: echoTranslate, priorities }, memory })
    expect(memory.state.waiting.map((player) => player.source)).toEqual([2])
    expect(stillHeld.shows()).toHaveLength(1)
  })
})

describe('capacity', () => {
  it('uses the smaller of sv_maxclients and the slots, read at each tick', () => {
    harness.capacity.maxClientsValue = 10
    harness.capacity.presentPlayersValue = 1
    harness.config.slotsValue = 1
    const waiting = joinAs(harness, 1)
    expect(harness.service.status().capacity).toBe(1)
    harness.config.slotsValue = 2
    harness.ticker.fire()
    expect(waiting.deferral.dones()).toHaveLength(1)
  })

  it('falls back to sv_maxclients without slots', () => {
    harness.capacity.maxClientsValue = 10
    expect(harness.service.status().capacity).toBe(10)
  })
})

describe('positions and wait', () => {
  it('numbers three players 1 to 3 of 3, one show each per tick, and renumbers after an admission', () => {
    serverFull(harness)
    const players = [1, 2, 3].map((source) => joinAs(harness, source))
    harness.clock.advance(QUEUE_UPDATE_MS)
    harness.ticker.fire()
    expect(players.map(({ deferral }) => deferral.shows()).map((shows) => shows.length)).toEqual([2, 2, 2])
    expect(players.map(({ deferral }) => decodeText(deferral.shows()[1]?.text).params)).toEqual([
      { position: 1, total: 3, level: '', waitedMs: QUEUE_UPDATE_MS, extra: '' },
      { position: 2, total: 3, level: '', waitedMs: QUEUE_UPDATE_MS, extra: '' },
      { position: 3, total: 3, level: '', waitedMs: QUEUE_UPDATE_MS, extra: '' },
    ])
    harness.capacity.maxClientsValue = 2
    harness.ticker.fire()
    expect(decodeText(players[2]?.deferral.shows()[2]?.text).params).toMatchObject({ position: 2, total: 2 })
  })

  it('sends the queue.position key with the level, the wait and the extra message', () => {
    serverFull(harness)
    for (let source = 1; source <= 11; source += 1) joinAs(harness, source, { priorities: source <= 2 ? ['staff'] : [] })
    const vip = joinAs(harness, 20, { priorities: ['vip'] })
    harness.config.extra = 'discord.gg/example'
    harness.clock.advance(260_000)
    harness.ticker.fire()
    expect(decodeText(vip.deferral.shows()[1]?.text)).toEqual({
      key: 'queue.position',
      params: { position: 3, total: 12, level: 'vip', waitedMs: 260_000, extra: 'discord.gg/example' },
    })
  })
})

describe('withdraw by the gate (I1)', () => {
  it('takes a waiting source out and never calls its deferral again', () => {
    serverFull(harness)
    const withdrawn = joinAs(harness, 1)
    harness.service.withdraw(1)
    harness.capacity.maxClientsValue = 5
    harness.ticker.fire()
    expect(withdrawn.deferral.calls).toHaveLength(1)
    expect(harness.service.status().waiting).toBe(0)
    expect(harness.recheck.checked).toEqual([])
  })

  it('gives back the place of a source being admitted', () => {
    harness.capacity.maxClientsValue = 1
    joinAs(harness, 1)
    harness.service.withdraw(1)
    expect(harness.service.status()).toMatchObject({ admitting: 0, occupied: 0 })
  })

  it('does nothing for an unknown source', () => {
    serverFull(harness)
    joinAs(harness, 1)
    harness.service.withdraw(42)
    expect(harness.service.status().waiting).toBe(1)
  })
})

describe('return after a crash (D20)', () => {
  beforeEach(() => {
    serverFull(harness)
    joinAs(harness, 1, { priorities: ['staff'] })
  })

  it('heads the queue within the grace, with a waiting line marked returning', () => {
    harness.service.playerLeft(LICENSE_IDENTIFIER)
    harness.clock.advance(3 * 60 * 1000)
    const back = joinAs(harness, 2, { identifier: LICENSE_IDENTIFIER, playerName: 'Back' })
    expect(back.result).toMatchObject({ position: 1, total: 2 })
    expect(harness.log.lines).toContainEqual(['waiting', 'Back', 1, 2, true])
  })

  it('takes an ordinary place after the grace plus one millisecond', () => {
    harness.service.playerLeft(LICENSE_IDENTIFIER)
    harness.clock.advance(3 * 60 * 1000 + 1)
    joinAs(harness, 2, { identifier: LICENSE_IDENTIFIER, playerName: 'Back' })
    expect(harness.log.lines).toContainEqual(['waiting', 'Back', 2, 2, false])
  })

  it('takes an ordinary place on a second join after the return was used', () => {
    harness.service.playerLeft(LICENSE_IDENTIFIER)
    joinAs(harness, 2, { identifier: LICENSE_IDENTIFIER })
    harness.service.withdraw(2)
    expect(joinAs(harness, 3, { identifier: LICENSE_IDENTIFIER }).result).toMatchObject({ position: 2, total: 2 })
  })

  it('never heads the queue when the grace is zero', () => {
    harness.config.graceMs = 0
    harness.service.playerLeft(LICENSE_IDENTIFIER)
    expect(joinAs(harness, 2, { identifier: LICENSE_IDENTIFIER }).result).toMatchObject({ position: 2, total: 2 })
  })

  it('never heads the queue without an identifier', () => {
    harness.service.playerLeft(null)
    expect(joinAs(harness, 2).result).toMatchObject({ position: 2, total: 2 })
  })

  it('forgets departures while the queue is switched off', () => {
    harness.service.setEnabled(false)
    harness.service.playerLeft(LICENSE_IDENTIFIER)
    harness.service.setEnabled(true)
    joinAs(harness, 1, { priorities: ['staff'] })
    expect(joinAs(harness, 2, { identifier: LICENSE_IDENTIFIER }).result).toMatchObject({ position: 2, total: 2 })
  })
})

describe('priorities read again at each tick (D26)', () => {
  function waitingNames(): readonly (string | null)[] {
    return harness.service.view(1).waiting.map((entry) => entry.levelName)
  }

  function playersInOrder(): readonly string[] {
    return harness.service.view(1).waiting.map((entry) => entry.playerName)
  }

  beforeEach(() => {
    serverFull(harness)
  })

  it('moves a player ahead at the next tick when a level is given during the wait', () => {
    joinAs(harness, 1)
    const second = joinAs(harness, 2)
    harness.priorities.bySource.set(2, ['vip'])
    harness.ticker.fire()
    expect(playersInOrder()).toEqual(['Player2', 'Player1'])
    expect(waitingNames()).toEqual(['vip', null])
    expect(decodeText(second.deferral.shows()[1]?.text).params).toMatchObject({ position: 1, total: 2, level: 'vip' })
  })

  it('moves a player back when the level is taken away', () => {
    joinAs(harness, 1, { priorities: ['vip'] })
    joinAs(harness, 2, { priorities: ['soutien'] })
    harness.priorities.bySource.set(1, [])
    harness.ticker.fire()
    expect(playersInOrder()).toEqual(['Player2', 'Player1'])
    expect(waitingNames()).toEqual(['soutien', null])
  })

  it('gives weight 0 to a level that left the convar', () => {
    joinAs(harness, 1, { priorities: ['soutien'] })
    joinAs(harness, 2, { priorities: ['vip'] })
    harness.config.levelsValue = [{ name: 'soutien', weight: 20 }]
    harness.ticker.fire()
    expect(playersInOrder()).toEqual(['Player1', 'Player2'])
    expect(waitingNames()).toEqual(['soutien', null])
  })

  it('keeps the old values of a player whose priorities cannot be read, and treats the others', () => {
    joinAs(harness, 1, { priorities: ['vip'] })
    joinAs(harness, 2)
    const third = joinAs(harness, 3)
    harness.priorities.failingSources.add(1)
    harness.priorities.bySource.set(3, ['staff'])
    harness.ticker.fire()
    expect(playersInOrder()).toEqual(['Player3', 'Player1', 'Player2'])
    expect(waitingNames()).toEqual(['staff', 'vip', null])
    expect(decodeText(third.deferral.shows()[1]?.text).params).toMatchObject({ position: 1, level: 'staff' })
  })

  it('keeps the arrival time and the return mark when the level changes', () => {
    harness.service.playerLeft(LICENSE_IDENTIFIER)
    joinAs(harness, 1, { identifier: LICENSE_IDENTIFIER, playerName: 'Back' })
    harness.clock.advance(10_000)
    joinAs(harness, 2, { priorities: ['staff'] })
    harness.priorities.bySource.set(2, ['staff', 'vip'])
    harness.priorities.bySource.set(1, [])
    harness.clock.advance(5000)
    harness.ticker.fire()
    expect(playersInOrder()).toEqual(['Back', 'Player2'])
    expect(harness.service.view(1).waiting.map((entry) => entry.waitedMs)).toEqual([15_000, 5000])
  })
})

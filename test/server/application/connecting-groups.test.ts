import { describe, expect, it } from 'vitest'
import { CONNECTING_GROUP_TTL_MS, ConnectingGroups } from '../../../src/server/application/connecting-groups'
import { QUEUE_MAX } from '../../../src/shared'
import { ManualClock } from '../../support/fake-ports'

const SOURCE = 65_536

describe('ConnectingGroups', () => {
  it('gives the level remembered for a source, and nothing for another one', () => {
    const groups = new ConnectingGroups(new ManualClock())
    groups.remember(SOURCE, 'vip')
    expect(groups.levelOf(SOURCE)).toBe('vip')
    expect(groups.levelOf(SOURCE + 1)).toBeNull()
  })

  it('forgets a source on demand', () => {
    const groups = new ConnectingGroups(new ManualClock())
    groups.remember(SOURCE, 'vip')
    groups.forget(SOURCE)
    expect(groups.levelOf(SOURCE)).toBeNull()
    expect(groups.size()).toBe(0)
  })

  it('stops giving a level 15 minutes after it was remembered, and drops it at the next remember', () => {
    const clock = new ManualClock()
    const groups = new ConnectingGroups(clock)
    groups.remember(SOURCE, 'vip')
    clock.advance(CONNECTING_GROUP_TTL_MS - 1)
    expect(groups.levelOf(SOURCE)).toBe('vip')
    clock.advance(1)
    expect(CONNECTING_GROUP_TTL_MS).toBe(15 * 60 * 1000)
    expect(groups.levelOf(SOURCE)).toBeNull()
    groups.remember(SOURCE + 1, 'staff')
    expect(groups.size()).toBe(1)
  })

  it('keeps at most QUEUE_MAX sources, the oldest one leaving first', () => {
    const groups = new ConnectingGroups(new ManualClock())
    for (let index = 0; index < QUEUE_MAX; index += 1) groups.remember(SOURCE + index, 'vip')
    expect(groups.size()).toBe(QUEUE_MAX)
    groups.remember(SOURCE + QUEUE_MAX, 'staff')
    expect(groups.size()).toBe(QUEUE_MAX)
    expect(groups.levelOf(SOURCE)).toBeNull()
    expect(groups.levelOf(SOURCE + 1)).toBe('vip')
    expect(groups.levelOf(SOURCE + QUEUE_MAX)).toBe('staff')
  })

  it('counts a source remembered again as the newest one', () => {
    const groups = new ConnectingGroups(new ManualClock())
    for (let index = 0; index < QUEUE_MAX; index += 1) groups.remember(SOURCE + index, 'vip')
    groups.remember(SOURCE, 'staff')
    groups.remember(SOURCE + QUEUE_MAX, 'vip')
    expect(groups.levelOf(SOURCE)).toBe('staff')
    expect(groups.levelOf(SOURCE + 1)).toBeNull()
  })
})

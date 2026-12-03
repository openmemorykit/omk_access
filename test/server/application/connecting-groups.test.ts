import { describe, expect, it } from 'vitest'
import { CONNECTING_GROUP_TTL_MS, ConnectingGroups } from '../../../src/server/application/connecting-groups'
import { QUEUE_MAX } from '../../../src/shared'
import { ManualClock } from '../../support/fake-ports'

const SOURCE = 65_536
const QUEUE_READ_INTERVAL_MS = 5000

describe('ConnectingGroups', () => {
  it('gives the level remembered for a source, and nothing for another one', () => {
    const groups = new ConnectingGroups(new ManualClock())
    groups.remember(SOURCE, 'vip')
    expect(groups.keepLevelWhileQueued(SOURCE)).toBe('vip')
    expect(groups.keepLevelWhileQueued(SOURCE + 1)).toBeNull()
  })

  it('forgets a source on demand', () => {
    const groups = new ConnectingGroups(new ManualClock())
    groups.remember(SOURCE, 'vip')
    groups.forget(SOURCE)
    expect(groups.keepLevelWhileQueued(SOURCE)).toBeNull()
    expect(groups.size()).toBe(0)
  })

  it('keeps the level past 15 minutes while the queue keeps reading it', () => {
    const clock = new ManualClock()
    const groups = new ConnectingGroups(clock)
    groups.remember(SOURCE, 'vip')
    for (let elapsed = 0; elapsed <= 2 * CONNECTING_GROUP_TTL_MS; elapsed += QUEUE_READ_INTERVAL_MS) {
      expect(groups.keepLevelWhileQueued(SOURCE)).toBe('vip')
      clock.advance(QUEUE_READ_INTERVAL_MS)
    }
  })

  it('drops the level 15 minutes after the queue last read it, at the next remember', () => {
    const clock = new ManualClock()
    const groups = new ConnectingGroups(clock)
    groups.remember(SOURCE, 'vip')
    clock.advance(QUEUE_READ_INTERVAL_MS)
    expect(groups.keepLevelWhileQueued(SOURCE)).toBe('vip')
    clock.advance(CONNECTING_GROUP_TTL_MS)
    groups.remember(SOURCE + 1, 'staff')
    expect(CONNECTING_GROUP_TTL_MS).toBe(15 * 60 * 1000)
    expect(groups.size()).toBe(1)
    expect(groups.keepLevelWhileQueued(SOURCE)).toBeNull()
  })

  it('gives nothing, and drops the entry, for a level left unread for 15 minutes', () => {
    const clock = new ManualClock()
    const groups = new ConnectingGroups(clock)
    groups.remember(SOURCE, 'vip')
    clock.advance(CONNECTING_GROUP_TTL_MS - 1)
    expect(groups.keepLevelWhileQueued(SOURCE)).toBe('vip')
    clock.advance(CONNECTING_GROUP_TTL_MS)
    expect(groups.keepLevelWhileQueued(SOURCE)).toBeNull()
    expect(groups.size()).toBe(0)
  })

  it('keeps at most QUEUE_MAX sources, the oldest one leaving first', () => {
    const groups = new ConnectingGroups(new ManualClock())
    for (let index = 0; index < QUEUE_MAX; index += 1) groups.remember(SOURCE + index, 'vip')
    expect(groups.size()).toBe(QUEUE_MAX)
    groups.remember(SOURCE + QUEUE_MAX, 'staff')
    expect(groups.size()).toBe(QUEUE_MAX)
    expect(groups.keepLevelWhileQueued(SOURCE)).toBeNull()
    expect(groups.keepLevelWhileQueued(SOURCE + 1)).toBe('vip')
    expect(groups.keepLevelWhileQueued(SOURCE + QUEUE_MAX)).toBe('staff')
  })

  it('counts a source remembered again as the newest one', () => {
    const groups = new ConnectingGroups(new ManualClock())
    for (let index = 0; index < QUEUE_MAX; index += 1) groups.remember(SOURCE + index, 'vip')
    groups.remember(SOURCE, 'staff')
    groups.remember(SOURCE + QUEUE_MAX, 'vip')
    expect(groups.keepLevelWhileQueued(SOURCE)).toBe('staff')
    expect(groups.keepLevelWhileQueued(SOURCE + 1)).toBeNull()
  })

  it('keeps the level of a source the queue just read, and drops the next-oldest one when the memory is full', () => {
    const groups = new ConnectingGroups(new ManualClock())
    for (let offset = 0; offset < QUEUE_MAX; offset += 1) groups.remember(SOURCE + offset, 'vip')
    expect(groups.keepLevelWhileQueued(SOURCE)).toBe('vip')
    groups.remember(SOURCE + QUEUE_MAX, 'vip')
    expect(groups.keepLevelWhileQueued(SOURCE)).toBe('vip')
    expect(groups.keepLevelWhileQueued(SOURCE + 1)).toBeNull()
    expect(groups.size()).toBe(QUEUE_MAX)
  })
})

import { describe, expect, it } from 'vitest'
import { CONNECTING_GROUP_TTL_MS, ConnectingGroups, LevelOrigin } from '../../../src/server/application/connecting-groups'
import { QUEUE_MAX } from '../../../src/shared'
import { ManualClock } from '../../support/fake-ports'

const SOURCE = 65_536
const QUEUE_READ_INTERVAL_MS = 5000

describe('ConnectingGroups', () => {
  it('gives the level remembered for a source, and nothing for another one', () => {
    const groups = new ConnectingGroups(new ManualClock())
    groups.remember(SOURCE, LevelOrigin.Group, 'vip')
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip'])
    expect(groups.keepLevelsWhileQueued(SOURCE + 1)).toEqual([])
  })

  it('forgets a source on demand', () => {
    const groups = new ConnectingGroups(new ManualClock())
    groups.remember(SOURCE, LevelOrigin.Group, 'vip')
    groups.forget(SOURCE)
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual([])
  })

  it('keeps the level past 15 minutes while the queue keeps reading it', () => {
    const clock = new ManualClock()
    const groups = new ConnectingGroups(clock)
    groups.remember(SOURCE, LevelOrigin.Group, 'vip')
    for (let elapsed = 0; elapsed <= 2 * CONNECTING_GROUP_TTL_MS; elapsed += QUEUE_READ_INTERVAL_MS) {
      expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip'])
      clock.advance(QUEUE_READ_INTERVAL_MS)
    }
  })

  it('drops the level 15 minutes after the queue last read it, at the next remember', () => {
    const clock = new ManualClock()
    const groups = new ConnectingGroups(clock)
    groups.remember(SOURCE, LevelOrigin.Group, 'vip')
    clock.advance(QUEUE_READ_INTERVAL_MS)
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip'])
    clock.advance(CONNECTING_GROUP_TTL_MS)
    groups.remember(SOURCE + 1, LevelOrigin.Group, 'staff')
    expect(CONNECTING_GROUP_TTL_MS).toBe(15 * 60 * 1000)
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual([])
    expect(groups.keepLevelsWhileQueued(SOURCE + 1)).toEqual(['staff'])
  })

  it('gives nothing, and drops the entry, for a level left unread for 15 minutes', () => {
    const clock = new ManualClock()
    const groups = new ConnectingGroups(clock)
    groups.remember(SOURCE, LevelOrigin.Group, 'vip')
    clock.advance(CONNECTING_GROUP_TTL_MS - 1)
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip'])
    clock.advance(CONNECTING_GROUP_TTL_MS)
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual([])
  })

  it('keeps at most QUEUE_MAX sources, the oldest one leaving first', () => {
    const groups = new ConnectingGroups(new ManualClock())
    for (let index = 0; index < QUEUE_MAX; index += 1) groups.remember(SOURCE + index, LevelOrigin.Group, 'vip')
    groups.remember(SOURCE + QUEUE_MAX, LevelOrigin.Group, 'staff')
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual([])
    expect(groups.keepLevelsWhileQueued(SOURCE + 1)).toEqual(['vip'])
    expect(groups.keepLevelsWhileQueued(SOURCE + QUEUE_MAX)).toEqual(['staff'])
  })

  it('counts a source remembered again as the newest one', () => {
    const groups = new ConnectingGroups(new ManualClock())
    for (let index = 0; index < QUEUE_MAX; index += 1) groups.remember(SOURCE + index, LevelOrigin.Group, 'vip')
    groups.remember(SOURCE, LevelOrigin.Group, 'staff')
    groups.remember(SOURCE + QUEUE_MAX, LevelOrigin.Group, 'vip')
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual(['staff'])
    expect(groups.keepLevelsWhileQueued(SOURCE + 1)).toEqual([])
  })

  it('keeps the level of a source the queue just read, and drops the next-oldest one when the memory is full', () => {
    const groups = new ConnectingGroups(new ManualClock())
    for (let offset = 0; offset < QUEUE_MAX; offset += 1) groups.remember(SOURCE + offset, LevelOrigin.Group, 'vip')
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip'])
    groups.remember(SOURCE + QUEUE_MAX, LevelOrigin.Group, 'vip')
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip'])
    expect(groups.keepLevelsWhileQueued(SOURCE + 1)).toEqual([])
  })
})

describe('ConnectingGroups by origin (task 12)', () => {
  it('keeps one level per origin, and gives both', () => {
    const groups = new ConnectingGroups(new ManualClock())
    groups.remember(SOURCE, LevelOrigin.Group, 'vip')
    groups.remember(SOURCE, LevelOrigin.Discord, 'staff')
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip', 'staff'])
  })

  it('replaces the level of one origin without touching the other', () => {
    const groups = new ConnectingGroups(new ManualClock())
    groups.remember(SOURCE, LevelOrigin.Group, 'vip')
    groups.remember(SOURCE, LevelOrigin.Discord, 'staff')
    groups.remember(SOURCE, LevelOrigin.Discord, 'vip')
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip', 'vip'])
  })

  it('forgets every origin of a source on demand', () => {
    const groups = new ConnectingGroups(new ManualClock())
    groups.remember(SOURCE, LevelOrigin.Group, 'vip')
    groups.remember(SOURCE, LevelOrigin.Discord, 'staff')
    groups.forget(SOURCE)
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual([])
  })

  it('counts a source with two origins once in the QUEUE_MAX bound', () => {
    const groups = new ConnectingGroups(new ManualClock())
    for (let index = 0; index < QUEUE_MAX; index += 1) groups.remember(SOURCE + index, LevelOrigin.Group, 'vip')
    groups.remember(SOURCE + QUEUE_MAX - 1, LevelOrigin.Discord, 'staff')
    expect(groups.keepLevelsWhileQueued(SOURCE)).toEqual(['vip'])
    expect(groups.keepLevelsWhileQueued(SOURCE + QUEUE_MAX - 1)).toEqual(['vip', 'staff'])
  })
})

import { describe, expect, it } from 'vitest'
import { LICENSE_IDENTIFIER, PLAYER_SOURCE, recordOf } from '../../support/fake-ports'
import { serviceWith, unavailableService } from './service-fixture'

describe('queueProfile with the level of the framework group', () => {
  it('adds the level of the group to the level of the record', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER, { priority: 'staff' })])
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    ports.groupLevels.levels.set(PLAYER_SOURCE, ['vip'])
    expect(service.queueProfile(PLAYER_SOURCE)).toEqual({ identifier: LICENSE_IDENTIFIER, priorities: ['staff', 'vip'] })
  })

  it('gives the level of the group to a player without a record, even while the state is unavailable', () => {
    const { service, ports } = unavailableService()
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    ports.groupLevels.levels.set(PLAYER_SOURCE, ['vip'])
    expect(service.queueProfile(PLAYER_SOURCE)).toEqual({ identifier: LICENSE_IDENTIFIER, priorities: ['vip'] })
  })
})

describe('queueProfile with the levels of every origin (task 12)', () => {
  it('adds the level of the group and the level of the Discord role', () => {
    const { service, ports } = serviceWith([recordOf(LICENSE_IDENTIFIER, { priority: 'vip' })])
    ports.identity.identifiers.set(PLAYER_SOURCE, [LICENSE_IDENTIFIER])
    ports.groupLevels.levels.set(PLAYER_SOURCE, ['vip', 'staff'])
    expect(service.queueProfile(PLAYER_SOURCE)).toEqual({ identifier: LICENSE_IDENTIFIER, priorities: ['vip', 'vip', 'staff'] })
  })
})

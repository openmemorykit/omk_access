import { createAccessService, type AccessService } from '../../../src/server/application/access-service'
import type { AccessSettings, PlayerRecord } from '../../../src/server/domain/player-record'
import { fakePorts, type FakePorts } from '../../support/fake-ports'

export const WHITELIST_ON: AccessSettings = { whitelistEnabled: true, queueEnabled: false }

export interface ServiceFixture {
  readonly service: AccessService
  readonly ports: FakePorts
}

export function serviceWith(records: readonly PlayerRecord[] = [], settings: AccessSettings | null = WHITELIST_ON): ServiceFixture {
  const ports = fakePorts({ records, settings })
  return { service: createAccessService(ports), ports }
}

export function unavailableService(): ServiceFixture {
  const ports = fakePorts()
  ports.repository.loadFailure = new Error('unreadable player:abc')
  return { service: createAccessService(ports), ports }
}

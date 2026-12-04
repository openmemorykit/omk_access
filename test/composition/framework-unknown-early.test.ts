import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import english from '../../locales/en.json'
import { FrameworkConvar } from '../../src/server/infrastructure/framework-config'
import { MYSQL_START_WAIT_MS } from '../../src/server/infrastructure/open-repository'
import { nextTurn } from '../support/fake-fivem-connection'
import { createServerWorld, type ServerWorld } from '../support/server-world'

const UNKNOWN_FRAMEWORK_LINE = english['framework.unknown'].replace('{value}', 'qbcore')

let world: ServerWorld

beforeEach(() => {
  world = createServerWorld()
})

afterEach(() => world.restore())

describe('the unknown framework line', () => {
  it('is written at start, before the database answers, and only once', async () => {
    world.convars.set(FrameworkConvar.Framework, 'qbcore')
    world.convars.set('omk_access_storage', 'mysql')
    world.sql.started = false
    await world.compose()
    expect(world.printed).toContain(UNKNOWN_FRAMEWORK_LINE)
    world.sql.started = true
    world.timer.advance(MYSQL_START_WAIT_MS)
    await nextTurn()
    expect(world.printed.filter((line) => line === UNKNOWN_FRAMEWORK_LINE)).toHaveLength(1)
  })
})

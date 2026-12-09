import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Convar } from '../../src/server/infrastructure/config'
import { FrameworkConvar } from '../../src/server/infrastructure/framework-config'
import { Outcome, RequestKind } from '../../src/shared'
import { createGroupDatabase, installEsxExports, type FakeEsx, type FakeGroupDatabase } from '../support/fake-esx'
import { createServerWorld, type ServerWorld } from '../support/server-world'

const GROUP_SOURCE = 9
const SEATED = `license:${'11aa'.repeat(10)}`
const GROUPED = `license:${'33cc'.repeat(10)}`
const FORBIDDEN = { outcome: Outcome.Forbidden }
const NOT_FORBIDDEN = { outcome: Outcome.Done }

let world: ServerWorld
let esx: FakeEsx
let database: FakeGroupDatabase

beforeEach(() => {
  world = createServerWorld()
  esx = installEsxExports()
  database = createGroupDatabase()
  world.sql.query = (statement) => database.query(statement)
})

afterEach(() => world.restore())

async function composeEsxWithAdminGroups(adminGroups: string): Promise<void> {
  world.convars.set(FrameworkConvar.Framework, 'esx')
  world.convars.set(FrameworkConvar.AdminGroups, adminGroups)
  world.convars.set(FrameworkConvar.GroupLevels, 'vip:vip')
  world.convars.set('omk_access_priorities', 'staff:100 vip:50')
  world.convars.set('omk_access_queue_slots', '1')
  world.convars.set(Convar.QueueCard, 'off')
  await world.compose()
}

function listPage(source: number): unknown {
  return world.ask(source, { kind: RequestKind.ListPage, page: 1 })
}

describe('omk_access_admin_groups none', () => {
  it.each(['none', 'None'])('refuses the admin group without the ACE and still gives the level of the vip group (%s)', async (adminGroups) => {
    await composeEsxWithAdminGroups(adminGroups)
    esx.groups.set(GROUP_SOURCE, 'admin')
    expect(listPage(GROUP_SOURCE)).toMatchObject(FORBIDDEN)
    world.events.aces.set(GROUP_SOURCE, new Set(['omk_access.admin']))
    expect(listPage(GROUP_SOURCE)).toMatchObject(NOT_FORBIDDEN)
    world.console('queue on')
    await world.connect(1, [SEATED])
    world.join(1, 1001)
    database.answer = [{ group: 'vip' }]
    const grouped = await world.connect(2, [GROUPED])
    expect(grouped.updates().at(-1)?.args[0]).toContain('Priority: vip.')
  })

  it('does not ask ESX for the group of a player, nor write the missing-ESX line, when no group administers (t9 M1)', async () => {
    await composeEsxWithAdminGroups('none')
    esx.failure = new Error('es_extended stopped')
    expect(listPage(GROUP_SOURCE)).toMatchObject(FORBIDDEN)
    expect(esx.calls).toEqual([])
    expect(world.printed.filter((line) => line.includes('es_extended'))).toEqual([])
  })

  it('lets none win over admin, with the invalidGroup line for admin', async () => {
    await composeEsxWithAdminGroups('none admin')
    esx.groups.set(GROUP_SOURCE, 'admin')
    expect(listPage(GROUP_SOURCE)).toMatchObject(FORBIDDEN)
    expect(world.printed).toContain('The convar omk_access_admin_groups holds an invalid group, ignored: admin')
  })
})

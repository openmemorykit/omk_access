import { NotificationTone } from '@openmemorykit/ui/contract'
import { describe, expect, it } from 'vitest'
import { AdminStatus, RadialState } from '../../../src/client/application/admin-status'
import { RequestKind } from '../../../src/shared'
import { createFakeServer, FORBIDDEN, type FakeServer } from '../../support/fake-server'
import { LEVELS } from '../../support/shared-fixtures'

const SESSION_CLOSED = 'closeEverything'
const ENTRY_ADDED = 'add'
const ENTRY_REMOVED = 'remove'
const ACCESS_REVOKED = 'ui.notify.accessRevoked'

interface Fixture {
  readonly server: FakeServer
  readonly status: AdminStatus
  readonly calls: string[]
  readonly said: { readonly tone: NotificationTone, readonly key: string }[]
}

function fixture(): Fixture {
  const calls: string[] = []
  const said: Fixture['said'] = []
  const server = createFakeServer()
  const status = new AdminStatus({
    server,
    radial: { add: () => { calls.push(ENTRY_ADDED); return true }, remove: () => { calls.push(ENTRY_REMOVED) } },
    session: { closeEverything: () => { calls.push(SESSION_CLOSED) } },
    notifier: { say: (tone, key) => void said.push({ tone, key }) },
    log: { warn: () => undefined },
  })
  return { server, status, calls, said }
}

function answerAdmin(server: FakeServer, admin: boolean): void {
  server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin, levels: admin ? LEVELS : [] })
}

describe('admin status: first answer', () => {
  it('removes the entry, closing nothing, when the first answer is forbidden', async () => {
    const { server, status, calls } = fixture()
    server.answer(RequestKind.AdminStatus, FORBIDDEN)
    expect(await status.start()).toBe(RadialState.NotAdmin)
    expect(calls).toEqual([ENTRY_REMOVED])
  })
})

describe('admin status: a player who stops being an administrator', () => {
  it('closes the open screens once, before removing the entry, when the entry was added', async () => {
    const { server, status, calls } = fixture()
    answerAdmin(server, true)
    expect(await status.start()).toBe(RadialState.Added)
    answerAdmin(server, false)
    expect(await status.start()).toBe(RadialState.NotAdmin)
    expect(calls).toEqual([ENTRY_ADDED, SESSION_CLOSED, ENTRY_REMOVED])
  })

  it('closes nothing at the first start of a player who is not an administrator', async () => {
    const { server, status, calls } = fixture()
    answerAdmin(server, false)
    expect(await status.start()).toBe(RadialState.NotAdmin)
    expect(calls).toEqual([ENTRY_REMOVED])
  })

  it('removes the entry, closing the screens, when the server answers forbidden to the status request', async () => {
    const { server, status, calls } = fixture()
    answerAdmin(server, true)
    await status.start()
    server.answer(RequestKind.AdminStatus, FORBIDDEN)
    expect(await status.start()).toBe(RadialState.NotAdmin)
    expect(calls).toEqual([ENTRY_ADDED, SESSION_CLOSED, ENTRY_REMOVED])
  })

  it('warns once that access is revoked when the entry was shown and the status answers not an administrator', async () => {
    const { server, status, said } = fixture()
    answerAdmin(server, true)
    await status.start()
    answerAdmin(server, false)
    await status.start()
    status.forbidden()
    expect(said).toEqual([{ tone: NotificationTone.Warning, key: ACCESS_REVOKED }])
  })

  it('warns nobody when the first answer is not an administrator', async () => {
    const { server, status, said } = fixture()
    answerAdmin(server, false)
    await status.start()
    expect(said).toEqual([])
  })

  it('closes the screens only once when the answer is not an administrator twice in a row', async () => {
    const { server, status, calls } = fixture()
    answerAdmin(server, true)
    await status.start()
    answerAdmin(server, false)
    await status.start()
    await status.start()
    expect(calls.filter((call) => call === SESSION_CLOSED)).toHaveLength(1)
  })
})

describe('admin status: a forbidden answer to another request (fin-access N1)', () => {
  it('closes the screens and removes the entry, then remembers that the player is no longer an administrator', async () => {
    const { server, status, calls } = fixture()
    answerAdmin(server, true)
    await status.start()
    status.forbidden()
    expect(calls).toEqual([ENTRY_ADDED, SESSION_CLOSED, ENTRY_REMOVED])
    answerAdmin(server, false)
    expect(await status.start()).toBe(RadialState.NotAdmin)
    expect(calls).toEqual([ENTRY_ADDED, SESSION_CLOSED, ENTRY_REMOVED, ENTRY_REMOVED])
  })
})

describe('admin status: telling the player the right is gone', () => {
  it('says once, as a warning, that the access is gone when another request is forbidden', async () => {
    const { server, status, said } = fixture()
    answerAdmin(server, true)
    await status.start()
    status.forbidden()
    expect(said).toEqual([{ tone: NotificationTone.Warning, key: 'ui.notify.accessRevoked' }])
  })

  it('says nothing more when several requests are forbidden together', async () => {
    const { server, status, said } = fixture()
    answerAdmin(server, true)
    await status.start()
    status.forbidden()
    status.forbidden()
    expect(said).toHaveLength(1)
  })

  it('says it again when the right came back and went away again', async () => {
    const { server, status, said } = fixture()
    answerAdmin(server, true)
    await status.start()
    status.forbidden()
    answerAdmin(server, true)
    await status.start()
    status.forbidden()
    expect(said).toHaveLength(2)
  })
})

describe('admin status: a forbidden answer and a not-an-administrator answer in either order (E1)', () => {
  const REVOKED_ONCE = [{ tone: NotificationTone.Warning, key: ACCESS_REVOKED }]

  it('warns once, removes the entry and ends not an administrator when a forbidden request comes before the status answer', async () => {
    const { server, status, calls, said } = fixture()
    answerAdmin(server, true)
    await status.start()
    status.forbidden()
    answerAdmin(server, false)
    expect(await status.start()).toBe(RadialState.NotAdmin)
    expect(said).toEqual(REVOKED_ONCE)
    expect(calls).toEqual([ENTRY_ADDED, SESSION_CLOSED, ENTRY_REMOVED, ENTRY_REMOVED])
    status.forbidden()
    expect(said).toEqual(REVOKED_ONCE)
  })

  it('warns once, removes the entry and ends not an administrator when the status answer comes before a forbidden request', async () => {
    const { server, status, calls, said } = fixture()
    answerAdmin(server, true)
    await status.start()
    answerAdmin(server, false)
    expect(await status.start()).toBe(RadialState.NotAdmin)
    status.forbidden()
    expect(said).toEqual(REVOKED_ONCE)
    expect(calls).toEqual([ENTRY_ADDED, SESSION_CLOSED, ENTRY_REMOVED, SESSION_CLOSED, ENTRY_REMOVED])
    answerAdmin(server, false)
    await status.start()
    expect(said).toEqual(REVOKED_ONCE)
  })

  it('warns once when the status request itself is answered forbidden and then not an administrator', async () => {
    const { server, status, said } = fixture()
    answerAdmin(server, true)
    await status.start()
    server.answer(RequestKind.AdminStatus, FORBIDDEN)
    await status.start()
    answerAdmin(server, false)
    expect(await status.start()).toBe(RadialState.NotAdmin)
    expect(said).toEqual(REVOKED_ONCE)
  })
})

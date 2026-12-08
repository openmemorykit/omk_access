import { describe, expect, it } from 'vitest'
import { sayDiscordStatus } from '../../../src/server/infrastructure/discord-status'

describe('sayDiscordStatus', () => {
  it('says off without valid Discord settings', () => {
    const said: unknown[] = []
    sayDiscordStatus({ mappedRoleCount: () => null }, true, (key, values) => { said.push({ key, values }) })
    expect(said).toEqual([{ key: 'console.status.discord.off', values: undefined }])
  })

  it('says off while the queue is off, without reading the settings', () => {
    const said: unknown[] = []
    let read = 0
    sayDiscordStatus({ mappedRoleCount: () => { read += 1; return 3 } }, false, (key, values) => { said.push({ key, values }) })
    expect(said).toEqual([{ key: 'console.status.discord.off', values: undefined }])
    expect(read).toBe(0)
  })

  it('says on with the number of mapped roles', () => {
    const said: unknown[] = []
    sayDiscordStatus({ mappedRoleCount: () => 3 }, true, (key, values) => { said.push({ key, values }) })
    expect(said).toEqual([{ key: 'console.status.discord.on', values: { count: 3 } }])
  })
})

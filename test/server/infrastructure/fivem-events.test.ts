import { describe, expect, it } from 'vitest'
import { FivemEvent } from '../../../src/server/infrastructure/fivem-events'

describe('FivemEvent', () => {
  it('holds the names of the FiveM events the resource listens to', () => {
    expect(FivemEvent).toEqual({
      PlayerConnecting: 'playerConnecting',
      PlayerJoining: 'playerJoining',
      PlayerDropped: 'playerDropped',
      ResourceStop: 'onResourceStop',
    })
  })
})

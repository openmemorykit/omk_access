import { describe, expect, it } from 'vitest'
import { RESTRICTED_IMPORTS, rulesBrokenBy } from './lint-fixture'

const SERVER_DOMAIN = 'src/server/domain/example.ts'
const CLIENT_DOMAIN = 'src/client/domain/example.ts'
const SERVER_APPLICATION = 'src/server/application/example.ts'
const CLIENT_APPLICATION = 'src/client/application/example.ts'
const SHARED = 'src/shared/example.ts'

async function refuses(path: string, source: string): Promise<boolean> {
  return (await rulesBrokenBy(path, `import ${source}\n`)).includes(RESTRICTED_IMPORTS)
}

describe('layer import guards', () => {
  describe.each([SERVER_DOMAIN, CLIENT_DOMAIN])('domain file %s', (path) => {
    it.each([
      "{ x } from '../infrastructure/clock'",
      "{ x } from '../../server/infrastructure/clock'",
      "{ x } from '../application/ports'",
      "{ x } from '../main'",
      "{ x } from '@citizenfx/server'",
      "{ x } from '@citizenfx/client'",
      "{ x } from '@openmemorykit/core/server'",
      "{ x } from '@openmemorykit/core/client'",
      "{ x } from '@openmemorykit/core/testing'",
      "{ x } from '@openmemorykit/ui/sdk'",
      "{ x } from '@openmemorykit/ui/sdk/core'",
    ])('refuses import %s', async (source) => {
      expect(await refuses(path, source)).toBe(true)
    })

    it.each([
      "{ x } from '../../shared/limits'",
      "{ x } from './sibling'",
      "{ x } from '@openmemorykit/core/shared'",
      "{ x } from '@openmemorykit/ui/contract'",
      "{ x } from 'valibot'",
    ])('accepts import %s', async (source) => {
      expect(await refuses(path, source)).toBe(false)
    })
  })

  it('refuses a server file that reaches into the client, and the reverse', async () => {
    expect(await refuses(SERVER_DOMAIN, "{ x } from '../../client/domain/panels'")).toBe(true)
    expect(await refuses(SERVER_APPLICATION, "{ x } from '../../client/application/ports'")).toBe(true)
    expect(await refuses('src/server/infrastructure/example.ts', "{ x } from '../../client/domain/panels'")).toBe(true)
    expect(await refuses('src/server/main.ts', "{ x } from '../client/main'")).toBe(true)
    expect(await refuses(CLIENT_DOMAIN, "{ x } from '../../server/domain/state'")).toBe(true)
    expect(await refuses(CLIENT_APPLICATION, "{ x } from '../../server/application/ports'")).toBe(true)
    expect(await refuses('src/client/infrastructure/example.ts', "{ x } from '../../server/domain/state'")).toBe(true)
    expect(await refuses('src/client/main.ts', "{ x } from '../server/main'")).toBe(true)
  })

  describe.each([SERVER_APPLICATION, CLIENT_APPLICATION])('application file %s', (path) => {
    it.each([
      "{ x } from '../infrastructure/clock'",
      "{ x } from '../main'",
      "{ x } from '@citizenfx/server'",
      "{ x } from '@openmemorykit/core/server'",
      "{ x } from '@openmemorykit/core/client'",
      "{ x } from '@openmemorykit/ui/sdk'",
    ])('refuses import %s', async (source) => {
      expect(await refuses(path, source)).toBe(true)
    })

    it.each([
      "{ x } from '../domain/rules'",
      "{ x } from './ports'",
      "{ x } from '../../shared/limits'",
      "type { x } from '@openmemorykit/ui/sdk/core'",
      "{ x } from '@openmemorykit/ui/contract'",
    ])('accepts import %s', async (source) => {
      expect(await refuses(path, source)).toBe(false)
    })
  })

  describe('infrastructure and composition', () => {
    it('lets infrastructure use natives, the runtime of its side, the SDK and its own ports', async () => {
      expect(await refuses('src/server/infrastructure/example.ts', "{ x } from '@citizenfx/server'")).toBe(false)
      expect(await refuses('src/server/infrastructure/example.ts', "{ x } from '@openmemorykit/core/server'")).toBe(false)
      expect(await refuses('src/client/infrastructure/example.ts', "{ x } from '@openmemorykit/ui/sdk'")).toBe(false)
      expect(await refuses('src/client/infrastructure/example.ts', "{ x } from '../application/ports'")).toBe(false)
    })

    it('refuses an import of main from infrastructure', async () => {
      expect(await refuses('src/server/infrastructure/example.ts', "{ x } from '../main'")).toBe(true)
    })

    it('lets main compose everything of its side', async () => {
      expect(await refuses('src/server/main.ts', "{ x } from './infrastructure/clock'")).toBe(false)
      expect(await refuses('src/server/main.ts', "{ x } from './application/ports'")).toBe(false)
      expect(await refuses('src/client/main.ts', "{ x } from './infrastructure/ui'")).toBe(false)
    })
  })

  describe('shared', () => {
    it.each([
      "{ x } from '../server/domain/state'",
      "{ x } from '../client/application/ports'",
      "{ x } from '../server/infrastructure/clock'",
      "{ x } from '@citizenfx/server'",
      "{ x } from '@openmemorykit/core/server'",
      "{ x } from '@openmemorykit/ui/sdk'",
      "{ x } from '@openmemorykit/ui/sdk/core'",
    ])('refuses import %s', async (source) => {
      expect(await refuses(SHARED, source)).toBe(true)
    })

    it.each(["{ x } from './limits'", "{ x } from '@openmemorykit/core/shared'", "* as v from 'valibot'", "{ x } from '../../locales/en.json'"])(
      'accepts import %s',
      async (source) => {
        expect(await refuses(SHARED, source)).toBe(false)
      },
    )
  })
})

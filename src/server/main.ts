import { createFivemConvarSource, createFivemKvpStore, createFivemServerTransport } from '@openmemorykit/core/server'
import { composeServer } from './infrastructure/compose-server'
import { createFivemConvarChanges } from './infrastructure/convar-changes'
import { createServerClock } from './infrastructure/clock'
import { createOxmysqlClient } from './infrastructure/oxmysql-client'
import { createIntervalTicker } from './infrastructure/ticker'
import { createHttpsGet } from './infrastructure/http-get'
import { createTimeoutTimer } from './infrastructure/timer'

const LOG_PREFIX = '[omk_access] '

composeServer({
  print: (line) => console.log(`${LOG_PREFIX}${line}`),
  createAdapters: () => {
    const timer = createTimeoutTimer()
    return {
      convars: createFivemConvarSource(),
      store: createFivemKvpStore(),
      sql: createOxmysqlClient(timer),
      transport: createFivemServerTransport(),
      ticker: createIntervalTicker(),
      timer,
      clock: createServerClock(),
      http: createHttpsGet(timer),
      convarChanges: createFivemConvarChanges(),
    }
  },
})

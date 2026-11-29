import { createFivemConvarSource, createFivemKvpStore, createFivemServerTransport } from '@openmemorykit/core/server'
import { composeServer } from './infrastructure/compose-server'
import { createServerClock } from './infrastructure/clock'
import { createIntervalTicker } from './infrastructure/ticker'

const LOG_PREFIX = '[omk_access] '

composeServer({
  convars: createFivemConvarSource(),
  store: createFivemKvpStore(),
  transport: createFivemServerTransport(),
  ticker: createIntervalTicker(),
  clock: createServerClock(),
  print: (line) => console.log(`${LOG_PREFIX}${line}`),
})

import { createFivemConvarSource, createFivemClientTransport } from '@openmemorykit/core/client'
import { createClientEvents, createRejectionLog } from '@openmemorykit/core/shared'
import { createUiClient } from '@openmemorykit/ui/sdk'
import { ACCESS_EVENT_SCHEMAS } from '../shared'
import { startAccessClient } from './infrastructure/start-access-client'

const LOG_PREFIX = '[omk_access] '
const print = (line: string): void => console.log(line)
const rejectionLog = createRejectionLog(print, { now: () => GetGameTimer() })

void startAccessClient({
  createUi: createUiClient,
  events: createClientEvents(ACCESS_EVENT_SCHEMAS, createFivemClientTransport(rejectionLog), rejectionLog),
  timer: {
    after: (milliseconds, task) => {
      const timeout = setTimeout(task, milliseconds)
      return () => clearTimeout(timeout)
    },
  },
  convars: createFivemConvarSource(),
  kit: {
    resourceState: (resource) => GetResourceState(resource),
    invokingResource: () => GetInvokingResource(),
    listen: (event, handler) => on(event, handler),
  },
  log: { warn: (line) => print(`${LOG_PREFIX}${line}`) },
})

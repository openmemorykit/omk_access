import { createFivemConvarSource, createFivemClientTransport } from '@openmemorykit/core/client'
import { createClientEvents, createRejectionLog } from '@openmemorykit/core/shared'
import { createUiClient } from '@openmemorykit/ui/sdk'
import { ACCESS_EVENT_SCHEMAS } from '../shared'
import { prefixedPrint } from './infrastructure/prefixed-print'
import { createTimeoutRequestTimer } from './infrastructure/request-timer'
import { startAccessClient } from './infrastructure/start-access-client'

const print = prefixedPrint((line) => console.log(line))
const rejectionLog = createRejectionLog(print, { now: () => GetGameTimer() })

void startAccessClient({
  createUi: createUiClient,
  events: createClientEvents(ACCESS_EVENT_SCHEMAS, createFivemClientTransport(rejectionLog), rejectionLog),
  timer: createTimeoutRequestTimer(),
  convars: createFivemConvarSource(),
  kit: {
    resourceState: (resource) => GetResourceState(resource),
    invokingResource: () => GetInvokingResource(),
    listen: (event, handler) => on(event, handler),
  },
  log: { warn: print },
})

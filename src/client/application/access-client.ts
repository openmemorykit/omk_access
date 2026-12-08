import { createAccessGateway } from './access-gateway'
import { AccessRadialEntry } from './access-radial'
import { createAccessSession } from './access-session'
import { AdminStatus, type NewerRequestFollows, type RadialState } from './admin-status'
import { createNotifier } from './notifier'
import { PlayerRecord } from './player-record'
import type { ClientLog, AccessServer, AccessUi, Translate } from './ports'
import { PriorityAdd } from './priority-add'
import { PriorityList } from './priority-list'
import { QueueScreen } from './queue-view'
import { WhitelistAdd } from './whitelist-add'
import { WhitelistList } from './whitelist-list'
import { WhitelistRefused } from './whitelist-refused'

export interface AccessClientParts {
  readonly ui: AccessUi
  readonly server: AccessServer
  readonly translate: Translate
  readonly log: ClientLog
}

export interface AccessClient {
  start(newerRequestFollows?: NewerRequestFollows): Promise<RadialState>
}

export function createAccessClient({ ui, server, translate, log }: AccessClientParts): AccessClient {
  const notifier = createNotifier(ui, translate)
  const gateway = createAccessGateway(server, notifier)
  const session = createAccessSession(ui)
  const record = new PlayerRecord({ ui, gateway, notifier, translate })
  const whitelist = new WhitelistList({
    ui, session, gateway, notifier, translate, record,
    form: new WhitelistAdd({ session, gateway, notifier, translate }),
    refused: new WhitelistRefused({ ui, gateway, translate }),
  })
  const priorities = new PriorityList({
    ui, session, gateway, translate, record,
    form: new PriorityAdd({ session, gateway, notifier, translate }),
  })
  const queue = new QueueScreen({ ui, session, gateway, notifier, translate })
  const radial = new AccessRadialEntry({
    ui, translate, log,
    destinations: { whitelist: () => whitelist.open(), priorities: () => priorities.open(), queue: () => queue.open() },
  })
  const adminStatus = new AdminStatus({ server, radial, session, notifier, log })
  gateway.onForbidden(() => adminStatus.forbidden())
  return { start: (newerRequestFollows) => adminStatus.start(newerRequestFollows) }
}

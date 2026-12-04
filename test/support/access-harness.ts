import type { Notification, Panel } from '@openmemorykit/ui/contract'
import type { UiClient } from '@openmemorykit/ui/sdk/core'
import { RadialState } from '../../src/client/application/admin-status'
import { createAccessClient, type AccessClient } from '../../src/client/application/access-client'
import type { ClientLog } from '../../src/client/application/ports'
import { RequestKind, type RecordView, type ListPageData, type PriorityLevel, type PriorityPageData, type ResponseData } from '../../src/shared'
import { listPage, priorityPage } from './client-fixtures'
import { createFakeServer, type FakeServer } from './fake-server'
import { createFakeUiClient, type FakeUiClient } from './fake-ui-client'
import { LEVELS } from './shared-fixtures'
import { translateEnglish } from './translate'

export interface Harness {
  readonly ui: FakeUiClient
  readonly server: FakeServer
  readonly logs: string[]
  readonly client: AccessClient
  readonly state?: RadialState
}

export function createHarness(): Harness {
  const ui = createFakeUiClient()
  const server = createFakeServer()
  const logs: string[] = []
  const log: ClientLog = { warn: (line) => void logs.push(line) }
  return { ui, server, logs, client: createAccessClient({ ui, server, translate: translateEnglish, log }) }
}

export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

export function panelsOf(ui: FakeUiClient, name: keyof UiClient): Panel[] {
  return ui.callsNamed(name).map((call) => call.args[0] as Panel)
}

export function lastPanel(ui: FakeUiClient, name: keyof UiClient): Panel {
  const panel = panelsOf(ui, name).at(-1)
  if (panel === undefined) throw new Error(`no ${name} call`)
  return panel
}

export function notificationTitles(ui: FakeUiClient): string[] {
  return ui.callsNamed('notify').map((call) => (call.args[0] as Notification).title)
}

export function answerList(server: FakeServer, page: Partial<ListPageData> = {}, levels: readonly PriorityLevel[] = LEVELS): void {
  server.answerDone(RequestKind.ListPage, { kind: RequestKind.ListPage, page: listPage(page), levels })
}

export function answerPriorities(server: FakeServer, page: Partial<PriorityPageData> = {}, levels: readonly PriorityLevel[] = LEVELS): void {
  server.answerDone(RequestKind.PriorityPage, { kind: RequestKind.PriorityPage, page: priorityPage(page), levels })
}

export function answerRecordView(server: FakeServer, kind: 'addEntry' | 'removeEntry' | 'setPriority', record: RecordView | null, levels: readonly PriorityLevel[] = LEVELS): void {
  server.answerDone(kind, { kind, entry: record, levels } as ResponseData)
}

export async function startAdmin(): Promise<Harness> {
  const harness = createHarness()
  harness.server.answerDone(RequestKind.AdminStatus, { kind: RequestKind.AdminStatus, admin: true, levels: LEVELS })
  const state = await harness.client.start()
  return { ...harness, state }
}

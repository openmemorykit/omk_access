import {
  CALL_DONE,
  CloseReason,
  ConfirmRequestSchema,
  FormPanelSchema,
  MenuPanelSchema,
  NotificationSchema,
  PanelSchema,
  PromptSchema,
  RadialEntrySchema,
  type CallResult,
  type FieldValue,
  type FormResult,
} from '@openmemorykit/ui/contract'
import type { FormHandlers, PanelHandlers, UiClient } from '@openmemorykit/ui/sdk/core'
import { validateContract, ValidationStatus } from '@openmemorykit/ui/validation'
import type * as v from 'valibot'

export interface RecordedCall {
  readonly name: keyof UiClient
  readonly args: readonly unknown[]
}

export interface FakeUiClient extends UiClient {
  readonly calls: RecordedCall[]
  callsNamed(name: keyof UiClient): RecordedCall[]
  confirmAnswer: boolean
  readonly resultByCallName: Map<keyof UiClient, CallResult>
  versionAnswer: ReturnType<UiClient['version']>
  select(panelId: string, itemId: string): void
  change(panelId: string, itemId: string, value: FieldValue): void
  submit(panelId: string, values: Readonly<Record<string, FieldValue>>): Promise<FormResult>
  closeFromKit(panelId: string, reason: CloseReason): void
  selectRadial(entryId: string, childId?: string): void
  completePrompt(promptId: string): void
}

type OpenHandlers = PanelHandlers & Partial<FormHandlers>

function checked<Schema extends v.GenericSchema>(schema: Schema, payload: unknown): void {
  const result = validateContract(schema, payload)
  if (result.status !== ValidationStatus.Accepted) throw new Error(`the screen sent a payload the kit would refuse: ${JSON.stringify(result.errors)}`)
}

export function createFakeUiClient(): FakeUiClient {
  const calls: RecordedCall[] = []
  const panels = new Map<string, OpenHandlers>()
  const radials = new Map<string, (childId: string | undefined) => void>()
  const prompts = new Map<string, () => void>()

  function record(name: keyof UiClient, ...args: unknown[]): CallResult {
    calls.push({ name, args })
    return fake.resultByCallName.get(name) ?? CALL_DONE
  }

  function handlersOf(panelId: string): OpenHandlers {
    const handlers = panels.get(panelId)
    if (handlers === undefined) throw new Error(`no open panel ${panelId}`)
    return handlers
  }

  const fake: FakeUiClient = {
    calls,
    callsNamed: (name) => calls.filter((call) => call.name === name),
    confirmAnswer: true,
    resultByCallName: new Map(),
    versionAnswer: null,
    openMenu(panel, handlers) {
      checked(MenuPanelSchema, panel)
      panels.set(panel.id, handlers)
      return record('openMenu', panel, handlers)
    },
    pushMenu(panel, parentId, handlers) {
      checked(MenuPanelSchema, panel)
      panels.set(panel.id, handlers)
      return record('pushMenu', panel, parentId, handlers)
    },
    openForm(panel, handlers) {
      checked(FormPanelSchema, panel)
      panels.set(panel.id, handlers)
      return record('openForm', panel, handlers)
    },
    updatePanel(panel) {
      checked(PanelSchema, panel)
      return record('updatePanel', panel)
    },
    closePanel(panelId) {
      const closed = panels.get(panelId)
      panels.delete(panelId)
      const result = record('closePanel', panelId)
      closed?.onClose?.(CloseReason.ClosedByOwner)
      return result
    },
    confirm(request) {
      checked(ConfirmRequestSchema, request)
      record('confirm', request)
      return Promise.resolve(fake.confirmAnswer)
    },
    notify(notification) {
      checked(NotificationSchema, notification)
      return record('notify', notification)
    },
    addRadialEntry(entry, onSelect) {
      checked(RadialEntrySchema, entry)
      radials.set(entry.id, onSelect)
      return record('addRadialEntry', entry)
    },
    removeRadialEntry: (entryId) => record('removeRadialEntry', entryId),
    showPrompt(prompt, onComplete) {
      checked(PromptSchema, prompt)
      prompts.set(prompt.id, onComplete)
      return record('showPrompt', prompt)
    },
    hidePrompt(promptId) {
      prompts.delete(promptId)
      return record('hidePrompt', promptId)
    },
    version: () => fake.versionAnswer,
    select: (panelId, itemId) => handlersOf(panelId).onSelect?.(itemId),
    change: (panelId, itemId, value) => handlersOf(panelId).onChange?.(itemId, value),
    submit(panelId, values) {
      const { onSubmit } = handlersOf(panelId)
      if (onSubmit === undefined) throw new Error(`panel ${panelId} is not a form`)
      return onSubmit(values)
    },
    closeFromKit(panelId, reason) {
      const { onClose } = handlersOf(panelId)
      panels.delete(panelId)
      onClose?.(reason)
    },
    selectRadial(entryId, childId) {
      const onSelect = radials.get(entryId)
      if (onSelect === undefined) throw new Error(`no radial entry ${entryId}`)
      onSelect(childId)
    },
    completePrompt(promptId) {
      const onComplete = prompts.get(promptId)
      if (onComplete === undefined) throw new Error(`no prompt ${promptId}`)
      onComplete()
    },
  }
  return fake
}

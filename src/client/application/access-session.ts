import type { FormPanel, MenuPanel } from '@openmemorykit/ui/contract'
import type { FormHandlers, PanelHandlers } from '@openmemorykit/ui/sdk/core'
import type { AccessUi } from './ports'

export interface AccessSession {
  openRootMenu(panel: MenuPanel, handlers: PanelHandlers): void
  openRootForm(panel: FormPanel, handlers: FormHandlers): void
  closeEverything(): void
}

export function createAccessSession(ui: Pick<AccessUi, 'openMenu' | 'openForm' | 'closePanel'>): AccessSession {
  let rootPanelId: string | undefined
  let everythingClosedSoNoListReopens = false

  function forgetWhenClosed(panelId: string, onClose: PanelHandlers['onClose']): NonNullable<PanelHandlers['onClose']> {
    return (reason) => {
      if (rootPanelId === panelId) rootPanelId = undefined
      if (!everythingClosedSoNoListReopens) onClose?.(reason)
    }
  }

  return {
    openRootMenu(panel, handlers) {
      everythingClosedSoNoListReopens = false
      rootPanelId = panel.id
      ui.openMenu(panel, { ...handlers, onClose: forgetWhenClosed(panel.id, handlers.onClose) })
    },
    openRootForm(panel, handlers) {
      everythingClosedSoNoListReopens = false
      rootPanelId = panel.id
      ui.openForm(panel, { ...handlers, onClose: forgetWhenClosed(panel.id, handlers.onClose) })
    },
    closeEverything() {
      everythingClosedSoNoListReopens = true
      if (rootPanelId !== undefined) ui.closePanel(rootPanelId)
      rootPanelId = undefined
    },
  }
}

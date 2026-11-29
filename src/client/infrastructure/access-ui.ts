import type { UiClient } from '@openmemorykit/ui/sdk/core'
import type { AccessUi } from '../application/ports'

export function createAccessUi(client: UiClient): AccessUi {
  return {
    openMenu: (panel, handlers) => client.openMenu(panel, handlers),
    pushMenu: (panel, parentId, handlers) => client.pushMenu(panel, parentId, handlers),
    openForm: (panel, handlers) => client.openForm(panel, handlers),
    updatePanel: (panel) => client.updatePanel(panel),
    closePanel: (panelId) => client.closePanel(panelId),
    confirm: (request) => client.confirm(request),
    notify: (notification) => client.notify(notification),
    addRadialEntry: (entry, onSelect) => client.addRadialEntry(entry, onSelect),
    removeRadialEntry: (entryId) => client.removeRadialEntry(entryId),
  }
}

import { buildRefusedPanel } from '../domain/refused-panel'
import type { FieldValues } from '../domain/form-fields'
import { RowPrefix, indexOfRow } from '../domain/row-ids'
import { RequestKind, WhitelistPanel, type RefusalView } from '../../shared'
import type { AccessGateway } from './access-gateway'
import type { AccessUi, Translate } from './ports'

export interface WhitelistRefusedParts {
  readonly ui: Pick<AccessUi, 'pushMenu'>
  readonly gateway: AccessGateway
  readonly translate: Translate
}

function prefillOf(refusal: RefusalView): FieldValues {
  return { identifier: refusal.identifier, label: refusal.playerName }
}

export class WhitelistRefused {
  constructor(private readonly parts: WhitelistRefusedParts) {}

  async open(onChosen: (prefill: FieldValues) => void): Promise<void> {
    const { ui, gateway, translate } = this.parts
    const data = await gateway.callForData<typeof RequestKind.RecentRefusals>({ kind: RequestKind.RecentRefusals })
    if (data === undefined) return
    const { refusals } = data
    ui.pushMenu(buildRefusedPanel(refusals, translate), WhitelistPanel.List, {
      onSelect(itemId) {
        const index = indexOfRow(RowPrefix.Refusal, itemId, refusals.length)
        const chosen = index === undefined ? undefined : refusals[index]
        if (chosen !== undefined) onChosen(prefillOf(chosen))
      },
    })
  }
}

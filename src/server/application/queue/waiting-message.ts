import type { MessageKey } from '../../../shared'
import type { WaitingPosition } from '../../domain/queue/tick'
import type { Translate } from '../ports'
import type { QueueConfig, WaitingCard, WaitingCardLink, WaitingMessage } from './ports'
import { positionText } from './queue-texts'

export const CardText = {
  Title: 'queue.cardTitle',
  Rank: 'queue.cardRank',
  OfTotal: 'queue.cardOfTotal',
  LevelLabel: 'queue.cardLevelLabel',
  WaitedLabel: 'queue.cardWaitedLabel',
  Waited: 'queue.cardWaited',
  LinkDefault: 'queue.cardLinkDefault',
} as const satisfies Record<string, MessageKey>

export interface WaitingSettings {
  readonly extra: string
  readonly cardEnabled: boolean
  readonly link: WaitingCardLink | null
}

function cardLink(config: QueueConfig, translate: Translate): WaitingCardLink | null {
  const url = config.cardLink()
  if (url === null) return null
  return { label: config.cardLinkLabel() ?? translate(CardText.LinkDefault), url }
}

export function readWaitingSettings(config: QueueConfig, translate: Translate): WaitingSettings {
  const cardEnabled = config.cardEnabled()
  return { extra: config.extraMessage(), cardEnabled, link: cardEnabled ? cardLink(config, translate) : null }
}

function waitingCard(translate: Translate, settings: WaitingSettings, levelName: string | null, place: WaitingPosition): WaitingCard {
  return {
    title: translate(CardText.Title),
    rank: translate(CardText.Rank, { position: place.position }),
    ofTotal: translate(CardText.OfTotal, { total: place.total }),
    place: place.position,
    total: place.total,
    levelLabel: translate(CardText.LevelLabel),
    level: levelName ?? '',
    waitedLabel: translate(CardText.WaitedLabel),
    waited: translate(CardText.Waited, { waitedMs: place.waitedMs }),
    extra: settings.extra,
    link: settings.link,
  }
}

export function waitingMessage(translate: Translate, settings: WaitingSettings, levelName: string | null, place: WaitingPosition): WaitingMessage {
  return {
    text: positionText(translate, levelName, place, settings.extra),
    card: settings.cardEnabled ? waitingCard(translate, settings, levelName, place) : null,
  }
}

import type { MessageKey } from '../../shared/message-key'
import type { Values } from './line-writer'

export interface DiscordStatusSource {
  mappedRoleCount(): number | null
}

type Say = (key: MessageKey, values?: Values) => void

export function sayDiscordStatus(discord: DiscordStatusSource, queueEnabled: boolean, say: Say): void {
  const count = queueEnabled ? discord.mappedRoleCount() : null
  if (count === null) say('console.status.discord.off')
  else say('console.status.discord.on', { count })
}

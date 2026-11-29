import { ActorKind, type Actor } from './ports'

export const CONSOLE_AUTHOR = 'console'

export function authorOf(actor: Actor): string {
  return actor.kind === ActorKind.Player ? actor.name : CONSOLE_AUTHOR
}

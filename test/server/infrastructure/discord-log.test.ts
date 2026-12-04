import { ONE_LINE_PER_OPERATION_INTERVAL_MS } from '@openmemorykit/core/shared'
import { describe, expect, it } from 'vitest'
import { createDiscordLog } from '../../../src/server/infrastructure/console-log'
import { Locale } from '../../../src/server/infrastructure/locale'
import { createTranslate } from '../../../src/server/infrastructure/translate'
import { ManualClock } from '../../support/fake-ports'

function discordLogging(locale: Locale = Locale.English): { log: ReturnType<typeof createDiscordLog>, lines: string[], clock: ManualClock } {
  const lines: string[] = []
  const clock = new ManualClock()
  return { log: createDiscordLog((line) => { lines.push(line) }, createTranslate(locale), clock), lines, clock }
}

describe('discord log', () => {
  it('writes a line for each configuration warning, neutralised, and never a token value', () => {
    const { log, lines } = discordLogging()
    log.invalidGuild('my-server^1\n')
    log.invalidToken()
    log.invalidRole('moderator:staff')
    log.unknownLevel('222222222222222222:gold')
    expect(lines).toEqual([
      'The convar omk_access_discord_guild is not a Discord server ID (17 to 20 digits): my-server^ 1 . Discord roles are off.',
      'The convar omk_access_discord_token is not a valid bot token (letters, digits, dot, dash, underscore; no "Bot " prefix). Discord roles are off.',
      'The convar omk_access_discord_role_levels holds an invalid pair, ignored: moderator:staff',
      'The pair 222222222222222222:gold of omk_access_discord_role_levels names a level missing from omk_access_priorities, ignored.',
    ])
  })

  it('writes one refusal line per minute at most', () => {
    const { log, lines, clock } = discordLogging()
    log.unauthorized(401)
    log.unauthorized(403)
    expect(lines).toEqual(['Discord refused the bot token or the server (status 401): check omk_access_discord_token and omk_access_discord_guild, and that the bot is on the server. No call to Discord for 60 s.'])
    clock.advance(ONE_LINE_PER_OPERATION_INTERVAL_MS)
    log.unauthorized(404)
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain('(status 404)')
  })

  it('writes one failure line per minute at most, with the status or no reply', () => {
    const { log, lines, clock } = discordLogging()
    log.failed(500)
    log.failed(null)
    clock.advance(ONE_LINE_PER_OPERATION_INTERVAL_MS)
    log.failed(null)
    expect(lines).toEqual([
      'Could not read the Discord roles of a connecting player (status 500). The player gets no role level.',
      'Could not read the Discord roles of a connecting player (no reply). The player gets no role level.',
    ])
  })

  it('keeps the refusal and the failure limits apart', () => {
    const { log, lines } = discordLogging()
    log.unauthorized(401)
    log.failed(500)
    expect(lines).toHaveLength(2)
  })

  it('writes the lines in French too', () => {
    const { log, lines } = discordLogging(Locale.French)
    log.invalidToken()
    log.unauthorized(401)
    log.failed(null)
    expect(lines).toEqual([
      'La convar omk_access_discord_token n\'est pas un jeton de robot valide (lettres, chiffres, point, tiret, tiret bas ; sans le préfixe « Bot »). Les rôles Discord sont coupés.',
      'Discord a refusé le jeton du robot ou le serveur (statut 401) : vérifie omk_access_discord_token et omk_access_discord_guild, et que le robot est sur le serveur. Aucun appel à Discord pendant 60 s.',
      'Impossible de lire les rôles Discord d\'un joueur en connexion (pas de réponse). Le joueur n\'a aucun niveau de rôle.',
    ])
  })
})

# omk_access

Whitelist and connection queue for FiveM, part of OMK, an open source FiveM suite written in TypeScript. It also gives each player an optional priority level that orders the queue.

## Status

Version 0.3.0, a preview. The server and the client are written and tested. The whitelist, the queue, the priorities, the ESX bridge (multicharacter `char` form), the MySQL storage (copy, restart, writes; no database outage was tried) and the connection card were checked in game with version 0.2.0, on a development server (ESX 1.15.2 with multicharacter, oxmysql 2.14.1, MariaDB). New in 0.3.0, covered by the tests and not tried in game yet: the Discord roles, the commands of the `pending:` journal, the refusal of an unknown `omk_access_storage` value, and the rights of the ESX groups (the `none` keyword, two group changes in a row). Expect changes before 1.0.

- A whitelist of player identifiers, off by default, managed in game with the `omk_ui` kit or from the console.
- A connection queue, off by default, that only acts when the server is full, with priority levels per player.
- No dependency on `omk_ui`: the connection barrier is on the server and keeps working when the kit restarts.
- Optional: the groups of ESX give the right to administer and a queue level (ESX bridge), the roles of a Discord server give queue levels (Discord roles), the records can live in MySQL (MySQL storage), and the queue shows a card to the waiting players (Connection card).

## Installation

1. Download `omk_access-<version>.zip` from [the releases](https://github.com/openmemorykit/omk_access/releases).
2. Unzip it into the `resources` folder of your server. It holds one `omk_access` folder: keep that name, it is the name of the resource and the key of its storage.
3. Add `ensure omk_access` to your `server.cfg`, early: before the resources that let players in, and anywhere relative to `omk_ui`. Start `oxmysql` and `es_extended` before it, if you use the MySQL storage or the ESX bridge. Keep only the lines you need:

```
ensure oxmysql
ensure es_extended
ensure omk_access
ensure omk_ui
```

`omk_access` declares no `dependency 'omk_ui'` on purpose. FiveM would stop `omk_access` together with the kit and would not start it again: the server would stay open until someone runs `ensure` by hand. The barrier is on the server and does not need the kit. The administration screens come back by themselves when the kit restarts. Without `omk_ui`, everything works from the console.

To build the archive yourself, see Commands.

## Convars

Set them in `server.cfg`. Put `setr omk_access_locale` before `ensure omk_access`: the language is read once, when the resource starts, so a change needs `restart omk_access`. The other convars are read each time they are used: they can come before or after `ensure`, and a `set` typed in the console applies at once. A wrong value falls back to its default and prints one line. The convars of the ESX bridge, of the MySQL storage and of the connection card are in their own sections (`omk_access_framework` and `omk_access_storage` are read once, like the language). The Discord convars are in the table below, and Discord roles tells how to use them.

```
setr omk_access_locale fr
set omk_access_identifiers "license discord"
set omk_access_contact "Ask in the support channel to be added."
set omk_access_priorities "vip:100 staff:500"
set omk_access_queue_slots 40
set omk_access_queue_message "Thanks for waiting, the server restarts at 4 am."
set omk_access_reconnect_grace 180
```

| Convar | Meaning | Default |
|---|---|---|
| `omk_access_locale` | Language of the texts: `en` or `fr`. Use `setr`: the client reads it too. Read once at start: set it before `ensure omk_access`, and restart the resource to change it. | `en` |
| `omk_access_identifiers` | Kinds of identifier the whitelist accepts, among `license`, `discord` and `steam`, separated by spaces or commas. An unknown kind is ignored with a line. | `license` |
| `omk_access_contact` | A free sentence added after the refusal text of the whitelist. | empty |
| `omk_access_priorities` | The priority levels, as `name:weight` pairs separated by spaces. See Queue. | none |
| `omk_access_queue_slots` | Number of places the queue fills, 1 to 2048. See Queue. | `sv_maxclients` |
| `omk_access_queue_message` | A free sentence added to the queue message. See Queue. | empty |
| `omk_access_reconnect_grace` | Seconds during which a player who left comes back at the head of the queue, 0 to 900. 0 turns it off. See Queue. | 180 |
| `omk_access_discord_guild` | ID of the Discord server whose roles give queue levels, 17 to 20 digits. | none |
| `omk_access_discord_token` | Token of the Discord bot that reads the roles, without the `Bot ` prefix. A secret, never shown in a line: see Discord roles for where to write it. | none |
| `omk_access_discord_role_levels` | `role:level` pairs separated by spaces, where the role is a Discord role ID. The level must be a name of `omk_access_priorities`; another pair is ignored with a line. A role gives a queue level only, never a right. Roles are read only when the three Discord convars are valid. | none |
| `omk_access_discord_cache_seconds` | Seconds during which an answer of Discord (roles, or "not a member") is kept, 0 to 300. 0 keeps nothing: every connection reads Discord again. The time runs from the moment Discord was read, not from the moment the role was added or removed. Read at every use. | 30 |

The texts are in `locales/en.json` and `locales/fr.json` of the repository and are built into the scripts. To change them, edit these files and build again.

## Permissions

Two ACE rights, both checked on the server:

- `omk_access.admin`: manages the whitelist, the priorities and the queue, from the in-game screens and from the `omk_access` command. The check is made on every request. Without it, a player gets no screen and the command answers that the permission is missing.
- `omk_access.bypass`: lets a player in even when the whitelist would refuse them. It only counts for the whitelist: a player with it still goes through the queue. It also lets players in while the access system is unavailable (see Limits).

The server console needs no right. With the ESX bridge, a group of ESX also gives `omk_access.admin` in game, never `omk_access.bypass` (see ESX bridge). Example, for the group `admin` and for one administrator (the identifier is invented, use yours):

```
add_ace group.admin omk_access.admin allow
add_ace group.admin omk_access.bypass allow
add_principal identifier.license:0123456789abcdef0123456789abcdef01234567 group.admin
```

## First start without locking yourself out

The whitelist and the queue start off. Enabling the whitelist before anyone is on it would refuse everybody, you included. Do it in this order:

1. Start the server with the whitelist off (its default) and connect. Nobody is refused yet.
2. Read your identifier: `license:` followed by 40 characters. The `status` command of the FiveM server console lists the identifiers available for each connected player (a Discord or Steam identifier only shows if that client is running). It also shows IP addresses: do not share that list.
3. Give yourself `omk_access.admin` and `omk_access.bypass` with `add_ace` and `add_principal` (see Permissions), in the server console or in `server.cfg`. In the console they apply at once. Keep `omk_access.bypass` while you enable the list.
4. Add yourself, in game (F1, then Access, Whitelist, Add) or from the console, check the list, then enable it.

```
omk_access whitelist add license:0123456789abcdef0123456789abcdef01234567 my main account
omk_access whitelist list
omk_access whitelist on
```

Enabling an empty list from the game is refused (nobody could join anymore). The console accepts it: use it knowing that only the players with `omk_access.bypass` get in.

Enabling the list, or removing an entry, never kicks a player who is already connected: it applies to the next connection.

## Refusal text

A refused player reads that the server is on a whitelist, and their identifier, so that they can give it to an administrator. If none of their identifiers is of an accepted kind, the text says so instead. `omk_access_contact` adds one free sentence after it; only that sentence is not translated. Each refusal is written in the console; the same identifier refused again several times in a minute is counted on one line.

## Queue

The queue is off by default. Turn it on with `omk_access queue on`, or with the switch of the Queue screen in game. The state is stored, so it survives a restart.

When the queue is on and the server has room, players go straight in. When the server is full, they wait: their connection screen shows their rank and the time they have waited, refreshed every 5 seconds. They get in as places free up.

Places. The queue fills `sv_maxclients`, or fewer places if you set `omk_access_queue_slots` (1 to 2048, never above `sv_maxclients`). A player admitted but still loading counts as a place for 3 minutes at most, so that two players are not let in on the same place.

Levels. `omk_access_priorities` lists up to 8 levels as `name:weight`, with a name of 1 to 16 characters among `a-z`, `0-9`, `_` and `-` (`none` is reserved), and a weight from 1 to 1000. A pair that does not fit, or a name used twice, is ignored with a line. A player gets a level from their record: the level cycle of the player record in game, `omk_access priority <identifier> <level>` in the console, or the Priorities screen. The level counts even when the player is not on the whitelist. A player who has several identifiers of the accepted kinds on records takes the strongest level. A level taken out of the convar stays on the record but weighs nothing, and the record shows it as unknown.

Order. First the players who come back after a connection loss (see Return after a crash), then the heavier weight, then the earlier arrival. A level given while a player waits applies at the next refresh.

Message. The waiting player reads one sentence: rank, number waiting, level and time waited. With the connection card (the default, see Connection card), the card replaces that sentence, and the sentence is what a player reads when the card is off or cannot be shown. `omk_access_queue_message` adds one free sentence after it, the same for everyone, on the card as in the sentence. Only that sentence is not translated.

Return after a crash. A player who drops from the server comes back at the head of the queue, before any level, if they reconnect within `omk_access_reconnect_grace` seconds (180 by default, up to 900). A player who only closes the waiting screen leaves the queue and gets no such return.

Limits of the queue:

- The queue lives in memory only. When the resource restarts, the waiting players are sent back with a message asking them to connect again. FiveM does not show them that message: they see its own generic connection failure instead.
- Turning the queue off ends the connection wait of the waiting players, without a refusal. They then go to the server, and FiveM itself refuses whoever is above `sv_maxclients`.
- It holds 200 players at most. The next one is refused with a message saying the queue is full.
- One place per player: a new connection with the same identifier (the first of an accepted kind) takes the place of the old one, which is ended with a message, and keeps its rank.
- A waiting player is checked again by the whitelist at the moment they enter: removed or refused since, they are refused then.
- The in-game view of the queue is read only: it shows the players, their level and their wait, and the switch. Nobody can be moved or removed.

## ESX bridge

Optional. Start `oxmysql` then `es_extended` before `omk_access` (see Installation). With `omk_access_framework esx`, the groups of ESX give two things: the right to administer in game, and a queue level. Without it (`none`, the default), nothing changes: rights come from the ACE only, levels from the records only. The bridge is never turned on by itself, even when ESX is running. `omk_access_framework` is read once, when the resource starts: restart `omk_access` to change it. An unknown value means `none`, with a line.

```
set omk_access_framework esx
set omk_access_admin_groups "admin owner"
set omk_access_group_levels "vip:vip mod:staff"
set omk_access_esx_identifier char
set omk_access_esx_characters 4
```

| Convar | Meaning | Default |
|---|---|---|
| `omk_access_framework` | `none` or `esx`. Read once at start. | `none` |
| `omk_access_admin_groups` | ESX groups that hold `omk_access.admin` in game, separated by spaces. A name is 1 to 32 characters among `a-z`, `0-9` and `_`; another name is ignored with a line. | `admin owner` |
| `omk_access_group_levels` | `group:level` pairs separated by spaces. The level must be a name of `omk_access_priorities`; another pair is ignored with a line. | none |
| `omk_access_esx_identifier` | How ESX writes `users.identifier`: `license` (the licence without `license:`) or `char` (multicharacter: `char1:<licence>`, `char2:<licence>`…). | `license` |
| `omk_access_esx_characters` | Number of characters read in the `char` form, 1 to 8. | 4 |

Rights. In game, a player administers when they have the ACE `omk_access.admin` or when their ESX group is in `omk_access_admin_groups`. The group is read from `es_extended` at every request (`RunStaticPlayerMethod` with `getGroup`), so a player moved from `admin` to `user` loses the screens at their next request. The Access entry appears once the character is chosen, and follows a change of group made in game. Two group changes less than a second apart are both followed: the second one reaches the player at the end of that second. The entry also follows a change of `omk_access_admin_groups` typed in the console (`omk_access_framework` is read once: changing it needs `restart omk_access`): every player is asked to refresh it at the end of the second that follows the first change, and changes close together make a single refresh. A player whose request is refused for lack of right gets the warning "You no longer have access to administration." once, and the Access entry is removed at once, with the open screens closed. The entry is added again without reconnecting, at the first status check that finds the right back: after a change of group, after a character is chosen, or after `restart omk_access`. A group never gives `omk_access.bypass`: letting players in without the whitelist stays an ACE written in `server.cfg`. The `omk_access` command typed in the F8 console checks only the ACE `omk_access.admin` (the server console needs no right): a group gives the in-game screens, not the command.

Levels. When the queue is on and `omk_access_group_levels` is not empty, the connection waits for the group after the whitelist check, while the screen still reads "Checking your access". The group is read in the ESX table `users` (columns `identifier` and `group`), with one prepared query: `identifier = ?` in the `license` form, `identifier IN (?, …)` over every character in the `char` form, where the strongest group is kept. The level of the group counts like a level of the record: the player takes the strongest of both. A player refused by the whitelist, or a connection while the queue is off, sends no query.

Failures. If ESX does not answer, the player is no administrator through a group. If the database fails or takes longer than 2 seconds, the player is placed in the queue without a group level, and one line is written (one per minute at most). A missing row, or a group `NULL`, gives no level. The level found is kept in memory as long as the player waits in the queue, however long the wait. Once the queue no longer holds them, it is given no more after 15 minutes at most, and then dropped.

Without the bridge. ESX also gives each player the ACE principal `group.<group>`, but only once they have chosen their character. This line is then enough for the rights in game, with `omk_access_framework none`:

```
add_ace group.admin omk_access.admin allow
```

It gives no level at connection: the principal does not exist yet then. The Access entry behaves as described in the Rights paragraph of this chapter. Covered by the tests; not tried in game.

Levels without rights. `set omk_access_admin_groups none` gives no ESX group the right to administer: rights then come from the ACE only, while `omk_access_group_levels` still gives its levels. The case does not matter (`None` works too). `none` wins over any other name of the list: `none admin` gives no right, and `admin` is ignored with a line. The Access entry disappears within a second for connected players, who get the warning "You no longer have access to administration." once (see Rights). An empty value means the default, `admin owner`. An ESX group named `none` can therefore never administer. If `es_extended` is missing or its export fails, one line says so (one per minute at most), and groups give no right until it answers.

## Discord roles

Optional. The roles a player holds on your Discord server can give a queue level, with or without the ESX bridge. A role gives a queue level only, never `omk_access.admin` nor `omk_access.bypass`. Discord is on when the three convars `omk_access_discord_guild`, `omk_access_discord_token` and `omk_access_discord_role_levels` are valid and the queue is on; otherwise no call leaves the server. They are read at every use: a change applies without a restart. `omk_access status` says `Discord: off.` or the number of roles mapped, never the token nor the server ID.

Create the bot. In the Discord developer portal, create an application, then its bot, and copy its token. Invite the bot to your server with no permission at all (`permissions=0`): it only has to be a member. Turn on the developer mode of Discord to copy the ID of the server and of each role (right click, "Copy ID").

Keep the token out of `server.cfg`. Write it in a file of its own, read by `exec`, that you never share nor commit.

In `server.cfg`:

```
exec discord-token.cfg
set omk_access_discord_guild 123456789012345678
set omk_access_discord_role_levels "222222222222222222:staff 333333333333333333:vip"
```

In `discord-token.cfg`, next to `server.cfg`:

```
set omk_access_discord_token "<token>"
```

Use `set`, never `setr` nor `sets`: `setr` sends the value to every client, `sets` shows it in the server list. The values above are examples: put your own IDs.

At connection. After the whitelist check, the server asks Discord for the roles of the player, while the screen still reads "Checking your access". With the ESX bridge, the group and the roles are asked at the same time. Both answers wait 2 seconds at most together; then the player is placed with what came in time, and the strongest level wins: record, group or role. A player refused by the whitelist, or a connection while the queue is off, sends no request. If the resource stops during that wait, the player reads the stop text.

What Discord does not give. The identifier `discord:` exists only if the player linked Discord, and only while the Discord desktop app runs on their computer when FiveM starts; without it, no request is made and the player has no Discord level. A player who is not a member of your server has no role. Discord gives no right in game.

Failures. Discord down, slow or refusing gives no Discord level and refuses nobody: the player is placed with their other levels, and one line is written (one per minute at most). An answer "not a member" is kept as long as `omk_access_discord_cache_seconds` says (30 seconds by default); an answer with roles too. A wrong token, a bot missing from the server or a wrong server ID writes one line (one per minute at most) and stops every call for 60 seconds; a rate limit of Discord stops them for the time Discord asks, 60 seconds at most. A player who connects during such a pause gets no Discord level (an answer still kept in memory counts), and the request is not sent again after the pause: they keep the place they were given. Covered by the tests; not tried in game yet.

## Connection card

While a player waits in the queue, their connection screen shows a card (an Adaptive Card) instead of the sentence: the title, the rank in large type, the number waiting, the level when the player has one, a bar of ten cells that fills up as the player moves forward, the time waited, the sentence of `omk_access_queue_message`, and an optional button that opens a link. Every text is translated, except the sentence and a button label set with `omk_access_queue_link_label`. The card is on by default.

```
set omk_access_queue_card off
```

| Convar | Meaning | Default |
|---|---|---|
| `omk_access_queue_card` | `on` shows the card, `off` shows the sentence only. Another value means `on`, with a line. | `on` |
| `omk_access_queue_link` | Address opened by the button, starting with `https://`, 200 characters at most. Another address is ignored with a line, and the card has no button. | none: no button |
| `omk_access_queue_link_label` | Text of the button, 32 characters at most. | "Open the link" |

The three convars are read at each refresh of the queue, every 5 seconds: a change applies without a restart.

Fallback. If FiveM cannot show the card to a player, that player reads the sentence until the end of their wait, and one line is written (one per minute at most).

Safety. The texts of the card are neutralised: colour codes and control characters are taken out, and the signs the card would read as formatting (`[`, `]`, `(`, `)`, `*`, `_`, the backquote and the backslash) are shown as typed, so the sentence cannot hide a link behind a label. `<` and `>` are not escaped: an address written between them stays plain text. The FiveM connection screen shows it without a link (checked in game). The sentence comes from you, the administrator, and a link written in it stays visible as typed. The button is the only link the card builds, and only from an `https://` address.

## Storage

The records and the two switches are in the key-value storage of FiveM (KVP) on the server, under the name of the resource (keys `player:<identifier>`, `settings` and `schema`). To back them up, stop the server, then copy the `db/` folder of the FXServer data folder: a copy made while it runs can be inconsistent. If you rename the folder `omk_access`, the records stay under the old name. An unreadable value is never erased: the access system is then unavailable, and `omk_access status` says so.

## MySQL storage

By default the records stay in the KVP (`omk_access_storage` at `kvp`). With `omk_access_storage` at `mysql`, they go to a MySQL or MariaDB database through oxmysql. The convar is read once, when the resource starts: restart `omk_access` to change it. It is read without case and without the spaces around it (`MySQL` means `mysql`); absent or empty, it means `kvp`. Any other value refuses connections (except for `omk_access.bypass`) and prints one line with the allowed values (`kvp`, `mysql`); `omk_access storage copy` is refused with the same line, `omk_access status` shows it, and `omk_access storage pending` still lists the journal, read only.

```
ensure oxmysql
set omk_access_storage mysql
ensure omk_access
```

- Start `oxmysql` before `omk_access`, as in the block above and in Installation. If it is not started yet, `omk_access` waits up to 30 s, then refuses connections (except for `omk_access.bypass`) until it restarts.
- At start, `omk_access` creates its two tables if they are absent (`CREATE TABLE IF NOT EXISTS`), then reads them once. The database user needs the CREATE, SELECT, INSERT, UPDATE and DELETE rights on them.
  - `omk_access_records`, one row per record: `identifier` (primary key, ASCII, up to 81 characters), `label` (up to 32), `allowed` (`TINYINT(1)`), `priority` (up to 16, or `NULL`), `added_by` (up to 24), `added_at` (milliseconds since 1970, `BIGINT`).
  - `omk_access_settings`, a single row with `id` at 1: `schema_version` (`1`), `whitelist_enabled` and `queue_enabled` (`TINYINT(1)`).
- Each row read goes through the same checks as a KVP value. A row edited by hand that is too long, of the wrong type or of another schema version makes the access system unavailable, as an unreadable KVP value does. In a `TINYINT(1)` column, 1 means on and any other value means off.
- Each change applies in memory at once, is written first in the KVP of the resource (keys `pending:<number>`), then goes to the database, one at a time and in order. A failed write is tried again after 1 s, 2 s, 4 s… up to 60 s, and the next ones wait for it. If the resource stops before the database confirms, it prints how many writes wait; they are sent at the next start, before the tables are read.
- Past 5 000 writes waiting, new changes are refused (unavailable) until the database answers again.
- If the tables are emptied by hand while writes wait, the next start sends nothing and refuses connections: see Writes waiting on empty tables below.
- `omk_access status` shows how many writes still wait for the database.

To move the records of the KVP to MySQL:

1. With `omk_access_storage` at `kvp` and oxmysql started, run `omk_access storage copy` in the server console. A player cannot run it, even with `omk_access.admin`.
2. The copy is refused if `omk_access_records` already holds a row, or if a record does not fit the columns, or while the KVP still holds writes waiting in its journal (`pending:` keys, left by a stop in `mysql` mode; set `omk_access_storage` back to `mysql` and restart so they are sent; on empty tables, see Writes waiting on empty tables): nothing is written then. From its start, changes are refused until `omk_access` restarts; a failed copy opens them again.
3. Once it succeeds, set `omk_access_storage` to `mysql` and restart `omk_access`. The KVP is kept as it was. Going back to `kvp`, on purpose or by leaving `omk_access_storage` empty, reloads the KVP as the copy left it: changes made in MySQL since then are missing, and a record removed since then comes back.

If `omk_access` starts in `mysql` with empty tables while the KVP still holds data, it refuses connections (except for `omk_access.bypass`) and prints these steps: a switch to MySQL never empties the whitelist.

### Writes waiting on empty tables

The journal (`pending:` keys) is checked once, at start. The state found then holds until the next restart, even if the tables are emptied while the resource runs.

If the tables are empty (emptied by hand, or a new database) while the journal holds writes, `omk_access` sends nothing, refuses connections (except for `omk_access.bypass`) and prints how many writes wait. In the server console (a player cannot run these commands, even with `omk_access.admin`):

1. `omk_access storage pending` lists the writes (kind and identifier, 20 at most) and says whether one of them holds the switches (`settings`).
2. Either `omk_access storage pending replay <count>`: the writes go into the tables in order, and each key is erased once the database confirms it. If a write fails, it stops and prints how many keys are left: run it again with that count. If only removals were waiting, the tables stay empty, and the next start asks for the copy when the KVP holds records.
3. Or `omk_access storage pending drop <count>`: the keys are erased, nothing is sent. The next start asks for the copy if the KVP holds records, or starts empty. The KVP keeps the list from before MySQL: after the copy, the players removed since the switch to MySQL come back.
4. Restart `omk_access`.

- `<count>` is the number of keys listed: another number is refused and nothing changes. A second command sent while one runs is refused too.
- Without a `settings` write in the journal, the switches come back at their defaults: the whitelist starts OFF. After the restart, run `omk_access whitelist on`. The line printed after the replay or the drop says so.
- If the journal holds unreadable keys, `omk_access` refuses connections and sends nothing as well. `omk_access storage pending drop-unreadable <count>` erases only those keys; the readable writes stay and are sent at the next restart (on empty tables, follow the steps above).
- In any other state, `replay`, `drop` and `drop-unreadable` are refused and nothing changes.

## Console commands

In the server console, no right is needed. In game, type the command in the F8 console: it needs the ACE `omk_access.admin` (a group of ESX does not give it, see ESX bridge), and the answer comes in the console and in the chat. Lists show 50 lines per page.

| Command | Effect |
|---|---|
| `omk_access status` | State of the whitelist, of the queue and the priority levels and, with MySQL, the writes still waiting |
| `omk_access whitelist status` | State of the whitelist, number of records, accepted kinds |
| `omk_access whitelist on` | Enable the whitelist |
| `omk_access whitelist off` | Disable the whitelist |
| `omk_access whitelist add <identifier> [label]` | Add an identifier, with an optional label of 32 characters at most |
| `omk_access whitelist remove <identifier>` | Take an identifier off the whitelist, keeping its priority level if any |
| `omk_access whitelist list [page]` | List the whitelist |
| `omk_access whitelist refused` | The 20 most recent refused identifiers, kept for 30 minutes |
| `omk_access queue status` | State, number waiting, places taken and total |
| `omk_access queue on` | Enable the queue |
| `omk_access queue off` | Disable the queue |
| `omk_access queue list [page]` | List the waiting players |
| `omk_access priority <identifier> <level> [label]` | Give a level to an identifier; `none` takes the level away |
| `omk_access priority list [page]` | List the records that have a level |
| `omk_access storage copy` | Copy the KVP records to MySQL (server console only, see MySQL storage) |
| `omk_access storage pending` | List the writes waiting in the KVP journal, 20 at most (server console only) |
| `omk_access storage pending replay <count>` | Send the journal into empty MySQL tables (see Writes waiting on empty tables) |
| `omk_access storage pending drop <count>` | Erase the journal without sending it (same section) |
| `omk_access storage pending drop-unreadable <count>` | Erase only the unreadable keys of the journal (same section) |

An identifier is `license:` followed by 40 hexadecimal characters, `discord:` followed by 17 to 20 digits, or `steam:` followed by 15 hexadecimal characters. It is stored in lower case. The accepted kinds come from `omk_access_identifiers`. There are at most 1000 records.

## In game

With `omk_ui` running, a player with `omk_access.admin` (or, with the ESX bridge, a group of `omk_access_admin_groups`) finds an Access entry in the radial menu of the kit (F1 by default), with three screens:

- Whitelist: the switch, the list, the refused attempts, and the form to add an identifier. Each row opens the player record: in the whitelist or not, level (a cycle through none and the levels, lowest to highest), date added, and removal of the record.
- Priorities: the records that have a level, and the form to add one.
- Queue: the switch, a refresh button and the waiting players, read only.

Each request is checked again on the server, limited in rate for each player, and written in the console with who changed what. A player without the right sees nothing.

## Limits

- Stopped or restarting, the resource filters nothing: the list and the queue only work while `omk_access` runs. Between the stop and the start, everybody can connect.
- If the stored data is unreadable, or the resource could not start properly, connections are refused rather than let in, except for the players with `omk_access.bypass`. Fix the storage, then restart the resource.
- Enabling the whitelist, or removing an entry, does not kick a player who is already connected.
- When `omk_ui` restarts, the barrier, the queue and the console do not notice. The screens close, and the Access entry comes back when the kit is ready again. If `omk_ui` is missing when the client script starts, the screens stay off and the client prints one line: use the console, or restart `omk_access` once the kit is running.
- The queue is in memory only, see Queue.

## Reading the code

Read it in this order, on the server side and on the client side:

1. `src/shared`: the vocabularies, the limits, and the types and schemas of the network exchanges, shared by both sides.
2. `domain` (`src/server/domain`, `src/client/domain`): the rules, in pure TypeScript, with no FiveM, no clock and no randomness: admission, identifiers, levels, and the order, join and tick of the queue.
3. `application` (`src/server/application`, `src/client/application`): the use cases and the ports (interfaces) they need, with no adapter.
4. `infrastructure` (`src/server/infrastructure`, `src/client/infrastructure`): the adapters to FiveM, to the KVP, to the console, to the kit and to the clock; the convars, the console command and the connection gate are there. Read these groups of files by feature:
   - ESX bridge: `framework-config.ts` (its convars), `esx-bridge.ts` (the adapter; `FrameworkBridge`, the port, is in `application/ports.ts`, and with `none` no bridge is built), `compose-framework.ts` (the composition), `admin-status-signal.ts` (server: asks every client to ask for its status again after the composition and on `esx:playerLoaded`/`esx:setGroup`; client: the listener), and on the application side `connecting-groups.ts` and `connecting-group-lookup.ts` (the level kept while a player connects). `domain/group-names.ts` and `domain/group-levels.ts` parse the two convars of groups, and `domain/level-pairs.ts` is the shared parser of the `name:level` pairs (`level-pairs-config.ts` reads them from a convar and warns once). `domain/setting-keywords.ts` holds the word `none`.
   - MySQL storage: `storage-kind.ts` (the convar), `open-repository.ts` (the choice and the wait for oxmysql), `oxmysql-client.ts` (the adapter), `mysql-repository.ts` with the `mysql` folder (tables, rows, statements, write journal and ordered write queue), `storage-copy.ts` with `storage-freeze.ts` and `storage-command.ts` (the copy from the KVP), `kvp-key-watch.ts` (the line when a KVP search may be cut).
   - Journal on empty tables: `start-state.ts` (the state fixed at start: `pendingOnEmptyTables`, `pendingUnreadable`), `mysql-repository.ts` with `mysql/read-tables.ts` and `mysql/kvp-holds-data.ts` (what decides it at start), `pending-command.ts` (the `storage pending` commands), `pending-list.ts` (the listing) and `pending-journal-lines.ts` (the lines of the log), `mysql/pending-replay.ts` (the replay and the erasing of keys), `pending-at-stop.ts` (the count printed at stop).
   - Discord roles: `domain/role-levels.ts` (the `role:level` pairs and the strongest level), `discord-config.ts` (the three convars, read at each use), `http-get.ts` (the one GET request, by the `https` module of Node), `discord-roles.ts` with `discord-reply.ts` (the call, the cache and the pauses), `discord-status.ts` (the line of `status`), `application/discord-level-lookup.ts` (the identifier `discord:` to a level), `application/connecting-level-lookup.ts` (the lookups of group and Discord together, 2 seconds at most), `compose-levels.ts` (the composition) and `connection-level-wait.ts` (the wait kept apart from the barrier, so that a stop ends it).
   - Connection card: `application/queue/waiting-message.ts` (the texts and the card data), `waiting-card.ts` (the pure rendering of the Adaptive Card), `one-shot-deferral.ts` (the display and its fallback to the sentence).
5. `main.ts`: the composition only, with no rule.

Two points are explained only by names in the code:

- The temporary source. During `playerConnecting`, the player has a temporary source, and the queue indexes the places it has admitted by it. At `playerJoining`, FiveM gives that temporary source only as an argument (`oldId`, a string), while the global `source` is already the final one. The gate therefore passes `Number(oldId)`. With the wrong one, each admitted place would stay held for the 3 minutes of the hold instead of being released at once, and the queue would let too few players in.
- The barrier is set first. `composeServer` registers the connection gate before it builds anything else. Until the composition has succeeded, the gate refuses every connection except those with `omk_access.bypass`; if the composition fails, it prints one line and the gate keeps refusing. An error during a check refuses too: nothing lets a player in by mistake.

## Commands

Node and npm are not required on the host. Run everything in Docker. npm needs `git` to fetch the OMK dependencies (tagged GitHub dependencies), so use the `node:22` image, which ships it. `--user` keeps `node_modules` owned by you instead of root:

```sh
docker run --rm --user $(id -u):$(id -g) -v "$PWD":/app -w /app -e HOME=/tmp node:22 sh -c 'npx -y npm@11.21.3 ci && npm run check'
```

`check` runs lint, the type checks, the tests with a 95 % coverage threshold, the build of the two scripts, the bundle guard and the version check. `npm run release` runs `check`, then writes `release/omk_access-<version>.zip`:

```sh
docker run --rm --user $(id -u):$(id -g) -v "$PWD":/app -w /app -e HOME=/tmp node:22 sh -c 'npx -y npm@11.21.3 ci && npm run release'
```

## License

MIT, see `LICENSE`.

# omk_access (français)

Liste blanche et file d'attente pour FiveM, partie d'OMK, une suite FiveM open source écrite en TypeScript. Elle donne aussi à chaque joueur un niveau de priorité facultatif, qui ordonne la file.

## État

Version 0.3.0, une préversion. Le serveur et le client sont écrits et testés. La liste blanche, la file, les priorités, le pont ESX (forme `char` du multipersonnage), le stockage MySQL (copie, redémarrage, écritures ; aucune panne de base n'a été essayée) et la carte de connexion ont été vérifiés en jeu avec la version 0.2.0, sur un serveur de développement (ESX 1.15.2 avec multipersonnage, oxmysql 2.14.1, MariaDB). Nouveaux dans la 0.3.0, couverts par les tests et pas encore essayés en jeu : les rôles Discord, les commandes du journal `pending:`, le refus d'une valeur inconnue d'`omk_access_storage`, et les droits des groupes ESX (le mot-clé `none`, deux changements de groupe de suite). Attends-toi à des changements avant la 1.0.

- Une liste blanche d'identifiants de joueurs, coupée par défaut, gérée en jeu avec le kit `omk_ui` ou depuis la console.
- Une file d'attente de connexion, coupée par défaut, qui n'agit que lorsque le serveur est plein, avec des niveaux de priorité par joueur.
- Aucune dépendance à `omk_ui` : la barrière de connexion est côté serveur et continue de fonctionner quand le kit redémarre.
- Facultatif : les groupes d'ESX donnent le droit d'administrer et un niveau dans la file (pont ESX), les rôles d'un serveur Discord donnent des niveaux dans la file (rôles Discord), les fiches peuvent vivre dans MySQL (stockage MySQL), et la file montre une carte aux joueurs en attente (carte de connexion).

## Installation

1. Télécharge `omk_access-<version>.zip` depuis [les releases](https://github.com/openmemorykit/omk_access/releases).
2. Décompresse-le dans le dossier `resources` de ton serveur. Il contient un dossier `omk_access` : garde ce nom, c'est celui de la ressource et la clé de son stockage.
3. Ajoute `ensure omk_access` à ton `server.cfg`, tôt : avant les ressources qui laissent entrer des joueurs, et n'importe où par rapport à `omk_ui`. Démarre `oxmysql` et `es_extended` avant elle, si tu utilises le stockage MySQL ou le pont ESX. Garde seulement les lignes dont tu as besoin :

```
ensure oxmysql
ensure es_extended
ensure omk_access
ensure omk_ui
```

`omk_access` ne déclare volontairement aucune `dependency 'omk_ui'`. FiveM arrêterait `omk_access` avec le kit et ne la relancerait pas : le serveur resterait ouvert jusqu'à un `ensure` fait à la main. La barrière est côté serveur et n'a pas besoin du kit. Les écrans d'administration reviennent seuls quand le kit redémarre. Sans `omk_ui`, tout fonctionne par la console.

Pour construire l'archive toi-même, vois Commandes.

## Convars

Pose-les dans `server.cfg`. Mets `setr omk_access_locale` avant `ensure omk_access` : la langue est lue une seule fois, au démarrage de la ressource, donc un changement demande `restart omk_access`. Les autres convars sont lues à chaque usage : elles peuvent venir avant ou après `ensure`, et un `set` tapé dans la console s'applique tout de suite. Une valeur fausse retombe sur son défaut et écrit une ligne. Les convars du pont ESX, du stockage MySQL et de la carte de connexion sont dans leurs propres sections (`omk_access_framework` et `omk_access_storage` sont lues une fois, comme la langue). Les convars Discord sont dans le tableau ci-dessous, et Rôles Discord dit comment s'en servir.

```
setr omk_access_locale fr
set omk_access_identifiers "license discord"
set omk_access_contact "Ask in the support channel to be added."
set omk_access_priorities "vip:100 staff:500"
set omk_access_queue_slots 40
set omk_access_queue_message "Thanks for waiting, the server restarts at 4 am."
set omk_access_reconnect_grace 180
```

| Convar | Sens | Défaut |
|---|---|---|
| `omk_access_locale` | Langue des textes : `en` ou `fr`. Utilise `setr` : le client la lit aussi. Lue une seule fois au démarrage : pose-la avant `ensure omk_access`, et relance la ressource pour la changer. | `en` |
| `omk_access_identifiers` | Genres d'identifiant que la liste blanche accepte, parmi `license`, `discord` et `steam`, séparés par des espaces ou des virgules. Un genre inconnu est ignoré, avec une ligne. | `license` |
| `omk_access_contact` | Une phrase libre ajoutée après le texte de refus de la liste blanche. | vide |
| `omk_access_priorities` | Les niveaux de priorité, en paires `nom:poids` séparées par des espaces. Voir File d'attente. | aucun |
| `omk_access_queue_slots` | Nombre de places que remplit la file, de 1 à 2048. Voir File d'attente. | `sv_maxclients` |
| `omk_access_queue_message` | Une phrase libre ajoutée au message de la file. Voir File d'attente. | vide |
| `omk_access_reconnect_grace` | Secondes pendant lesquelles un joueur parti revient en tête de file, de 0 à 900. 0 coupe le retour. Voir File d'attente. | 180 |
| `omk_access_discord_guild` | Identifiant du serveur Discord dont les rôles donnent des niveaux de file, 17 à 20 chiffres. | aucun |
| `omk_access_discord_token` | Jeton du robot Discord qui lit les rôles, sans le préfixe `Bot `. Un secret, qu'aucune ligne n'affiche : vois Rôles Discord pour savoir où l'écrire. | aucun |
| `omk_access_discord_role_levels` | Paires `rôle:niveau` séparées par des espaces, où le rôle est un identifiant de rôle Discord. Le niveau doit être un nom de `omk_access_priorities` ; une autre paire est ignorée avec une ligne. Un rôle donne seulement un niveau de file, jamais un droit. Les rôles ne sont lus que si les trois convars Discord sont valides. | aucune |
| `omk_access_discord_cache_seconds` | Secondes pendant lesquelles une réponse de Discord (rôles, ou « pas membre ») est gardée, de 0 à 300. 0 ne garde rien : chaque connexion relit Discord. Le délai court depuis la lecture de Discord, pas depuis l'ajout ou le retrait du rôle. Lue à chaque usage. | 30 |

Les textes sont dans `locales/en.json` et `locales/fr.json` du dépôt et compilés dans les scripts. Pour les changer, modifie ces fichiers et recompile.

## Droits

Deux droits ACE, tous deux vérifiés sur le serveur :

- `omk_access.admin` : gère la liste blanche, les priorités et la file, depuis les écrans en jeu et depuis la commande `omk_access`. La vérification se fait à chaque requête. Sans lui, un joueur n'a aucun écran et la commande répond que la permission manque.
- `omk_access.bypass` : laisse entrer un joueur même quand la liste blanche le refuserait. Il ne vaut que pour la liste blanche : un joueur qui l'a passe quand même par la file. Il laisse aussi entrer pendant que le système d'accès est indisponible (voir Limites).

La console du serveur n'a besoin d'aucun droit. Avec le pont ESX, un groupe d'ESX donne aussi `omk_access.admin` en jeu, jamais `omk_access.bypass` (voir Pont ESX). Exemple, pour le groupe `admin` et pour un administrateur (l'identifiant est inventé, mets le tien) :

```
add_ace group.admin omk_access.admin allow
add_ace group.admin omk_access.bypass allow
add_principal identifier.license:0123456789abcdef0123456789abcdef01234567 group.admin
```

## Première mise en route sans te fermer la porte

La liste blanche et la file démarrent coupées. Activer la liste blanche avant que quelqu'un y figure refuserait tout le monde, toi compris. Procède dans cet ordre :

1. Démarre le serveur avec la liste blanche coupée (son défaut) et connecte-toi. Personne n'est encore refusé.
2. Lis ton identifiant : `license:` suivi de 40 caractères. La commande `status` de la console du serveur FiveM liste les identifiants disponibles de chaque joueur connecté (un identifiant Discord ou Steam n'apparaît que si ce client est lancé). Elle montre aussi les adresses IP : ne partage pas cette liste.
3. Donne-toi `omk_access.admin` et `omk_access.bypass` avec `add_ace` et `add_principal` (voir Droits), dans la console du serveur ou dans `server.cfg`. Dans la console, ils s'appliquent tout de suite. Garde `omk_access.bypass` pendant que tu actives la liste.
4. Ajoute-toi, en jeu (F1, puis Accès, Liste blanche, Ajouter) ou depuis la console, vérifie la liste, puis active-la.

```
omk_access whitelist add license:0123456789abcdef0123456789abcdef01234567 my main account
omk_access whitelist list
omk_access whitelist on
```

Activer une liste vide depuis le jeu est refusé (plus personne ne pourrait entrer). La console l'accepte : sers-t'en en sachant que seuls les joueurs avec `omk_access.bypass` entrent.

Activer la liste, ou retirer une entrée, n'expulse jamais un joueur déjà connecté : cela vaut à la prochaine connexion.

## Texte de refus

Un joueur refusé lit que le serveur est sur liste blanche, et son identifiant, pour qu'il le donne à un administrateur. Si aucun de ses identifiants n'est d'un genre accepté, le texte le dit à la place. `omk_access_contact` ajoute une phrase libre après ; seule cette phrase n'est pas traduite. Chaque refus est écrit dans la console ; le même identifiant refusé plusieurs fois en une minute est compté sur une seule ligne.

## File d'attente

La file est coupée par défaut. Active-la avec `omk_access queue on`, ou avec l'interrupteur de l'écran File d'attente en jeu. L'état est stocké : il survit à un redémarrage.

File activée, tant que le serveur a de la place, les joueurs entrent directement. Quand le serveur est plein, ils attendent : leur écran de connexion montre leur rang et le temps d'attente, rafraîchis toutes les 5 secondes. Ils entrent à mesure que des places se libèrent.

Places. La file remplit `sv_maxclients`, ou moins de places si tu poses `omk_access_queue_slots` (de 1 à 2048, jamais au-dessus de `sv_maxclients`). Un joueur admis qui charge encore compte pour une place pendant 3 minutes au plus, pour ne pas faire entrer deux joueurs sur la même place.

Niveaux. `omk_access_priorities` liste jusqu'à 8 niveaux en `nom:poids`, avec un nom de 1 à 16 caractères parmi `a-z`, `0-9`, `_` et `-` (`none` est réservé), et un poids de 1 à 1000. Une paire qui ne convient pas, ou un nom répété, est ignorée avec une ligne. Un joueur reçoit son niveau sur sa fiche : le cycle de niveau de la fiche en jeu, `omk_access priority <identifiant> <niveau>` en console, ou l'écran Priorités. Le niveau compte même si le joueur n'est pas sur la liste blanche. Un joueur qui a plusieurs identifiants des genres acceptés sur des fiches prend le niveau le plus fort. Un niveau retiré de la convar reste sur la fiche mais ne pèse plus rien, et la fiche l'affiche comme inconnu.

Ordre. D'abord les joueurs qui reviennent après une coupure (voir Retour après un crash), puis le poids le plus lourd, puis l'arrivée la plus ancienne. Un niveau donné pendant qu'un joueur attend s'applique au rafraîchissement suivant.

Message. Le joueur en attente lit une phrase : son rang, le nombre de joueurs en attente, son niveau et le temps d'attente. Avec la carte de connexion (le défaut, voir Carte de connexion), la carte remplace cette phrase, et la phrase est ce que lit un joueur quand la carte est coupée ou ne peut pas être montrée. `omk_access_queue_message` ajoute une phrase libre après, la même pour tous, sur la carte comme dans la phrase. Seule cette phrase n'est pas traduite.

Retour après un crash. Un joueur qui sort du serveur revient en tête de file, avant tout niveau, s'il se reconnecte dans les `omk_access_reconnect_grace` secondes (180 par défaut, jusqu'à 900). Un joueur qui ferme seulement l'écran d'attente quitte la file et n'a pas ce retour.

Limites de la file :

- La file n'existe qu'en mémoire. Quand la ressource redémarre, les joueurs en attente sont renvoyés avec un message qui leur demande de se reconnecter. FiveM ne leur montre pas ce message : ils voient à la place son propre échec de connexion générique.
- Couper la file termine l'attente des joueurs en attente, sans refus. Ils vont alors vers le serveur, et FiveM refuse lui-même ceux qui dépassent `sv_maxclients`.
- Elle contient 200 joueurs au plus. Le suivant est refusé avec un message qui dit que la file est pleine.
- Une place par joueur : une nouvelle connexion du même identifiant (le premier d'un genre accepté) prend la place de l'ancienne, qui est terminée avec un message, et garde son rang.
- Un joueur en attente est revérifié par la liste blanche au moment d'entrer : retiré ou refusé entre-temps, il est refusé à ce moment.
- La vue en jeu de la file est en lecture seule : elle montre les joueurs, leur niveau et leur attente, et l'interrupteur. On ne peut déplacer ni retirer personne.

## Pont ESX

Facultatif. Démarre `oxmysql` puis `es_extended` avant `omk_access` (voir Installation). Avec `omk_access_framework esx`, les groupes d'ESX donnent deux choses : le droit d'administrer en jeu, et un niveau dans la file. Sans lui (`none`, le défaut), rien ne change : les droits viennent des ACE seules, les niveaux des fiches seules. Le pont ne s'allume jamais tout seul, même quand ESX tourne. `omk_access_framework` est lue une fois, au démarrage de la ressource : redémarre `omk_access` pour la changer. Une valeur inconnue vaut `none`, avec une ligne.

```
set omk_access_framework esx
set omk_access_admin_groups "admin owner"
set omk_access_group_levels "vip:vip mod:staff"
set omk_access_esx_identifier char
set omk_access_esx_characters 4
```

| Convar | Sens | Défaut |
|---|---|---|
| `omk_access_framework` | `none` ou `esx`. Lue une fois au démarrage. | `none` |
| `omk_access_admin_groups` | Groupes ESX qui ont `omk_access.admin` en jeu, séparés par des espaces. Un nom fait 1 à 32 caractères parmi `a-z`, `0-9` et `_` ; un autre nom est ignoré avec une ligne. | `admin owner` |
| `omk_access_group_levels` | Paires `groupe:niveau` séparées par des espaces. Le niveau doit être un nom de `omk_access_priorities` ; une autre paire est ignorée avec une ligne. | aucune |
| `omk_access_esx_identifier` | Comment ESX écrit `users.identifier` : `license` (la licence sans `license:`) ou `char` (multipersonnage : `char1:<licence>`, `char2:<licence>`…). | `license` |
| `omk_access_esx_characters` | Nombre de personnages lus dans la forme `char`, de 1 à 8. | 4 |

Droits. En jeu, un joueur administre s'il a l'ACE `omk_access.admin` ou si son groupe ESX est dans `omk_access_admin_groups`. Le groupe est lu auprès d'`es_extended` à chaque requête (`RunStaticPlayerMethod` avec `getGroup`) : un joueur passé d'`admin` à `user` perd les écrans à sa requête suivante. L'entrée Accès apparaît une fois le personnage choisi, et suit un changement de groupe fait en jeu. Deux changements de groupe séparés de moins d'une seconde sont suivis tous les deux : le second arrive au joueur à la fin de cette seconde. L'entrée suit aussi un changement de `omk_access_admin_groups` tapé dans la console (`omk_access_framework` est lue une fois : la changer demande `restart omk_access`) : tous les joueurs sont invités à la rafraîchir à la fin de la seconde qui suit le premier changement, et des changements rapprochés ne font qu'un rafraîchissement. Un joueur dont la requête est refusée faute de droit reçoit l'avertissement « Tu n'as plus accès à l'administration. » une seule fois, et l'entrée Accès est retirée tout de suite, les écrans ouverts étant fermés. L'entrée est ajoutée de nouveau, sans reconnexion, à la première vérification de statut qui retrouve le droit : après un changement de groupe, après le choix d'un personnage, ou après `restart omk_access`. Un groupe ne donne jamais `omk_access.bypass` : laisser entrer sans liste blanche reste une ACE écrite dans `server.cfg`. La commande `omk_access` tapée dans la console F8 ne vérifie que l'ACE `omk_access.admin` (la console du serveur n'a besoin d'aucun droit) : un groupe donne les écrans en jeu, pas la commande.

Niveaux. Quand la file est active et que `omk_access_group_levels` n'est pas vide, la connexion attend le groupe après la vérification de la liste blanche, l'écran affichant toujours « Vérification de ton accès ». Le groupe est lu dans la table `users` d'ESX (colonnes `identifier` et `group`), par une seule requête préparée : `identifier = ?` dans la forme `license`, `identifier IN (?, …)` sur tous les personnages dans la forme `char`, où le groupe le plus fort est gardé. Le niveau du groupe compte comme un niveau de fiche : le joueur prend le plus fort des deux. Un joueur refusé par la liste blanche, ou une connexion pendant que la file est coupée, n'envoie aucune requête.

Pannes. Si ESX ne répond pas, le joueur n'est pas administrateur par un groupe. Si la base échoue ou met plus de 2 secondes, le joueur est placé dans la file sans niveau de groupe, et une ligne est écrite (une par minute au plus). Une ligne absente, ou un groupe `NULL`, ne donne aucun niveau. Le niveau trouvé est gardé en mémoire tant que le joueur attend dans la file, quelle que soit la durée de l'attente. Une fois que la file ne le tient plus, il n'est plus donné au bout de 15 minutes au plus, puis il est effacé.

Sans le pont. ESX donne aussi à chaque joueur le principal ACE `group.<groupe>`, mais seulement une fois son personnage choisi. Cette ligne suffit alors pour les droits en jeu, avec `omk_access_framework none` :

```
add_ace group.admin omk_access.admin allow
```

Elle ne donne aucun niveau à la connexion : le principal n'existe pas encore à ce moment. L'entrée Accès se comporte comme dit dans le paragraphe Droits de ce chapitre. Couvert par les tests ; pas essayé en jeu.

Niveaux sans droits. `set omk_access_admin_groups none` ne donne à aucun groupe ESX le droit d'administrer : les droits viennent alors des ACE seules, et `omk_access_group_levels` donne toujours ses niveaux. La casse ne compte pas (`None` marche aussi). `none` l'emporte sur tout autre nom de la liste : `none admin` ne donne aucun droit, et `admin` est ignoré avec une ligne. L'entrée Accès disparaît dans la seconde pour les joueurs connectés, qui reçoivent une fois l'avertissement « Tu n'as plus accès à l'administration. » (voir Droits). Une valeur vide vaut le défaut, `admin owner`. Un groupe ESX nommé `none` ne peut donc jamais administrer. Si `es_extended` manque ou que son export échoue, une ligne le dit (une par minute au plus), et les groupes ne donnent aucun droit tant qu'il ne répond pas.

## Rôles Discord

Facultatif. Les rôles qu'un joueur a sur ton serveur Discord peuvent donner un niveau de file, avec ou sans le pont ESX. Un rôle donne un niveau de file seulement, jamais `omk_access.admin` ni `omk_access.bypass`. Discord est actif quand les trois convars `omk_access_discord_guild`, `omk_access_discord_token` et `omk_access_discord_role_levels` sont valides et que la file est ouverte ; sinon aucun appel ne sort du serveur. Elles sont lues à chaque usage : un changement s'applique sans redémarrage. `omk_access status` dit `Discord : désactivé.` ou le nombre de rôles reliés, jamais le jeton ni l'identifiant du serveur.

Créer le robot. Dans le portail des développeurs de Discord, crée une application, puis son robot (bot), et copie son jeton. Invite le robot sur ton serveur sans aucune permission (`permissions=0`) : il doit seulement en être membre. Active le mode développeur de Discord pour copier l'identifiant du serveur et de chaque rôle (clic droit, « Copier l'identifiant »).

Garde le jeton hors de `server.cfg`. Écris-le dans un fichier à lui, lu par `exec`, que tu ne partages ni ne publies jamais.

Dans `server.cfg` :

```
exec discord-token.cfg
set omk_access_discord_guild 123456789012345678
set omk_access_discord_role_levels "222222222222222222:staff 333333333333333333:vip"
```

Dans `discord-token.cfg`, à côté de `server.cfg` :

```
set omk_access_discord_token "<token>"
```

Utilise `set`, jamais `setr` ni `sets` : `setr` envoie la valeur à chaque client, `sets` l'affiche dans la liste des serveurs. Les valeurs ci-dessus sont des exemples : mets tes propres identifiants.

À la connexion. Après la vérification de la liste blanche, le serveur demande à Discord les rôles du joueur, pendant que l'écran affiche encore « Vérification de ton accès ». Avec le pont ESX, le groupe et les rôles sont demandés en même temps. Les deux réponses attendent 2 secondes au plus ensemble ; ensuite le joueur est placé avec ce qui est arrivé à temps, et le niveau le plus fort gagne : fiche, groupe ou rôle. Un joueur refusé par la liste blanche, ou une connexion pendant que la file est coupée, n'envoie aucune demande. Si la ressource s'arrête pendant cette attente, le joueur lit le texte d'arrêt.

Ce que Discord ne donne pas. L'identifiant `discord:` n'existe que si le joueur a lié Discord, et seulement si l'application Discord de bureau tourne sur son PC au lancement de FiveM ; sans lui, aucune demande n'est faite et le joueur n'a pas de niveau Discord. Un joueur qui n'est pas membre de ton serveur n'a aucun rôle. Discord ne donne aucun droit en jeu.

Pannes. Discord en panne, lent ou qui refuse ne donne aucun niveau Discord et ne refuse personne : le joueur est placé avec ses autres niveaux, et une ligne est écrite (une par minute au plus). Une réponse « pas membre » est gardée le temps que dit `omk_access_discord_cache_seconds` (30 secondes par défaut) ; une réponse avec des rôles aussi. Un jeton faux, un robot absent du serveur ou un identifiant de serveur faux écrit une ligne (une par minute au plus) et arrête tout appel pendant 60 secondes ; une limite de débit de Discord les arrête le temps que Discord demande, 60 secondes au plus. Un joueur qui se connecte pendant une telle pause n'a pas de niveau Discord (une réponse encore gardée en mémoire compte encore), et la demande n'est pas refaite après la pause : il garde la place qu'il a reçue. Couvert par les tests ; pas encore essayé en jeu.

## Carte de connexion

Pendant qu'un joueur attend dans la file, son écran de connexion montre une carte (une Adaptive Card) à la place de la phrase : le titre, le rang en grand, le nombre de joueurs en attente, le niveau quand le joueur en a un, une barre de dix cases qui se remplit à mesure qu'il avance, le temps d'attente, la phrase de `omk_access_queue_message`, et un bouton facultatif qui ouvre un lien. Tous les textes sont traduits, sauf la phrase et un libellé de bouton donné par `omk_access_queue_link_label`. La carte est active par défaut.

```
set omk_access_queue_card off
```

| Convar | Sens | Défaut |
|---|---|---|
| `omk_access_queue_card` | `on` montre la carte, `off` montre la phrase seule. Une autre valeur vaut `on`, avec une ligne. | `on` |
| `omk_access_queue_link` | Adresse ouverte par le bouton, qui commence par `https://`, 200 caractères au plus. Une autre adresse est ignorée avec une ligne, et la carte n'a pas de bouton. | aucune : pas de bouton |
| `omk_access_queue_link_label` | Texte du bouton, 32 caractères au plus. | « Ouvrir le lien » |

Les trois convars sont lues à chaque rafraîchissement de la file, toutes les 5 secondes : un changement s'applique sans redémarrage.

Repli. Si FiveM ne peut pas montrer la carte à un joueur, ce joueur lit la phrase jusqu'à la fin de son attente, et une ligne est écrite (une par minute au plus).

Sécurité. Les textes de la carte sont neutralisés : les codes de couleur et les caractères de contrôle sont retirés, et les signes que la carte lirait comme une mise en forme (`[`, `]`, `(`, `)`, `*`, `_`, l'accent grave et la barre oblique inverse) s'affichent tels quels, si bien que la phrase ne peut pas cacher de lien derrière un libellé. `<` et `>` ne sont pas échappés : une adresse écrite entre eux reste du texte. L'écran de connexion de FiveM l'affiche sans lien (vérifié en jeu). La phrase vient de toi, l'administrateur, et un lien écrit dedans reste visible tel quel. Le bouton est le seul lien que la carte fabrique, et seulement à partir d'une adresse `https://`.

## Stockage

Les fiches et les deux interrupteurs sont dans le stockage clé-valeur de FiveM (KVP) du serveur, sous le nom de la ressource (clés `player:<identifiant>`, `settings` et `schema`). Pour les sauvegarder, arrête le serveur, puis copie le dossier `db/` du dossier de données de FXServer : une copie faite pendant qu'il tourne peut être incohérente. Si tu renommes le dossier `omk_access`, les fiches restent sous l'ancien nom. Une valeur illisible n'est jamais effacée : le système d'accès est alors indisponible, et `omk_access status` le dit.

## Stockage MySQL

Par défaut, les fiches restent dans le KVP (`omk_access_storage` à `kvp`). Avec `omk_access_storage` à `mysql`, elles vont dans une base MySQL ou MariaDB, par oxmysql. La convar est lue une fois, au démarrage de la ressource : redémarre `omk_access` pour la changer. Elle est lue sans casse et sans les espaces autour (`MySQL` vaut `mysql`) ; absente ou vide, elle vaut `kvp`. Toute autre valeur refuse les connexions (sauf `omk_access.bypass`) et écrit une ligne avec les valeurs admises (`kvp`, `mysql`) ; `omk_access storage copy` est refusée avec la même ligne, `omk_access status` la montre, et `omk_access storage pending` liste toujours le journal, en lecture seule.

```
ensure oxmysql
set omk_access_storage mysql
ensure omk_access
```

- Démarre `oxmysql` avant `omk_access`, comme dans le bloc ci-dessus et dans Installation. S'il n'est pas encore démarré, `omk_access` l'attend 30 s au plus, puis refuse les connexions (sauf `omk_access.bypass`) jusqu'à son redémarrage.
- Au démarrage, `omk_access` crée ses deux tables si elles manquent (`CREATE TABLE IF NOT EXISTS`), puis les lit une fois. L'utilisateur de la base a besoin des droits CREATE, SELECT, INSERT, UPDATE et DELETE sur elles.
  - `omk_access_records`, une ligne par fiche : `identifier` (clé primaire, ASCII, 81 caractères au plus), `label` (32 au plus), `allowed` (`TINYINT(1)`), `priority` (16 au plus, ou `NULL`), `added_by` (24 au plus), `added_at` (millisecondes depuis 1970, `BIGINT`).
  - `omk_access_settings`, une seule ligne, `id` à 1 : `schema_version` (`1`), `whitelist_enabled` et `queue_enabled` (`TINYINT(1)`).
- Chaque ligne lue passe par les mêmes contrôles qu'une valeur du KVP. Une ligne modifiée à la main, trop longue, d'un mauvais type ou d'une autre version de schéma rend le système d'accès indisponible, comme une valeur illisible du KVP. Dans une colonne `TINYINT(1)`, 1 veut dire activé et toute autre valeur désactivé.
- Chaque changement s'applique tout de suite en mémoire, s'écrit d'abord dans le KVP de la ressource (clés `pending:<numéro>`), puis part vers la base, un à la fois et dans l'ordre. Une écriture en échec est réessayée après 1 s, 2 s, 4 s… jusqu'à 60 s, et les suivantes l'attendent. Si la ressource s'arrête avant que la base confirme, elle écrit combien d'écritures attendent ; elles partent au démarrage suivant, avant la lecture des tables.
- Au-delà de 5 000 écritures en attente, les nouveaux changements sont refusés (indisponible) tant que la base ne répond pas.
- Si les tables sont vidées à la main alors que des écritures attendent, le démarrage suivant n'envoie rien et refuse les connexions : vois Écritures en attente sur des tables vides plus bas.
- `omk_access status` montre combien d'écritures attendent encore la base.

Pour passer les fiches du KVP à MySQL :

1. Avec `omk_access_storage` à `kvp` et oxmysql démarré, lance `omk_access storage copy` dans la console du serveur. Un joueur ne peut pas la lancer, même avec `omk_access.admin`.
2. La copie est refusée si `omk_access_records` contient déjà une ligne, ou si une fiche ne tient pas dans les colonnes, ou tant que le KVP garde des écritures en attente dans son journal (clés `pending:`, laissées par un arrêt en mode `mysql` ; repasse `omk_access_storage` à `mysql` et redémarre pour qu'elles partent ; sur des tables vides, vois Écritures en attente sur des tables vides) : rien n'est écrit alors. Dès son début, les changements sont refusés jusqu'au redémarrage d'`omk_access` ; une copie en échec les rouvre.
3. Une fois réussie, passe `omk_access_storage` à `mysql` et redémarre `omk_access`. Le KVP reste tel quel. Revenir à `kvp`, exprès ou en laissant `omk_access_storage` vide, recharge le KVP tel que la copie l'a laissé : les changements faits dans MySQL depuis manquent, et une fiche retirée depuis revient.

Si `omk_access` démarre en `mysql` avec des tables vides alors que le KVP a encore des données, il refuse les connexions (sauf `omk_access.bypass`) et écrit ces étapes : un passage à MySQL ne vide jamais la liste blanche.

### Écritures en attente sur des tables vides

Le journal (clés `pending:`) est examiné une fois, au démarrage. L'état trouvé alors tient jusqu'au redémarrage suivant, même si les tables sont vidées pendant que la ressource tourne.

Si les tables sont vides (vidées à la main, ou une base neuve) alors que le journal garde des écritures, `omk_access` n'envoie rien, refuse les connexions (sauf `omk_access.bypass`) et écrit combien d'écritures attendent. Dans la console du serveur (un joueur ne peut pas lancer ces commandes, même avec `omk_access.admin`) :

1. `omk_access storage pending` liste les écritures (genre et identifiant, 20 au plus) et dit si l'une d'elles porte les interrupteurs (`settings`).
2. Soit `omk_access storage pending replay <nombre>` : les écritures partent dans les tables, dans l'ordre, et chaque clé est effacée dès que la base la confirme. Si une écriture échoue, la commande s'arrête et écrit combien de clés restent : relance-la avec ce nombre. Si seuls des retraits attendaient, les tables restent vides, et le démarrage suivant demande la copie quand le KVP a des fiches.
3. Soit `omk_access storage pending drop <nombre>` : les clés sont effacées, rien n'est envoyé. Le démarrage suivant demande la copie si le KVP a des fiches, ou démarre à vide. Le KVP garde la liste d'avant MySQL : après la copie, les joueurs retirés depuis le passage à MySQL reviennent.
4. Redémarre `omk_access`.

- `<nombre>` est le nombre de clés listées : un autre nombre est refusé et rien ne change. Une deuxième commande lancée pendant qu'une autre tourne est refusée aussi.
- Sans écriture `settings` dans le journal, les interrupteurs reviennent à leurs défauts : la liste blanche démarre coupée. Après le redémarrage, lance `omk_access whitelist on`. La ligne écrite après le `replay` ou le `drop` le dit.
- Si le journal a des clés illisibles, `omk_access` refuse aussi les connexions et n'envoie rien. `omk_access storage pending drop-unreadable <nombre>` n'efface que ces clés ; les écritures lisibles restent et partent au redémarrage suivant (sur des tables vides, suis les étapes ci-dessus).
- Dans tout autre état, `replay`, `drop` et `drop-unreadable` sont refusées et rien ne change.

## Commandes de console

Dans la console du serveur, aucun droit n'est nécessaire. En jeu, tape la commande dans la console F8 : elle demande l'ACE `omk_access.admin` (un groupe d'ESX ne la donne pas, voir Pont ESX), et la réponse arrive dans la console et dans le chat. Les listes montrent 50 lignes par page.

| Commande | Effet |
|---|---|
| `omk_access status` | État de la liste blanche, de la file et des niveaux de priorité et, avec MySQL, les écritures encore en attente |
| `omk_access whitelist status` | État de la liste blanche, nombre de fiches, genres acceptés |
| `omk_access whitelist on` | Active la liste blanche |
| `omk_access whitelist off` | Coupe la liste blanche |
| `omk_access whitelist add <identifiant> [libellé]` | Ajoute un identifiant, avec un libellé facultatif de 32 caractères au plus |
| `omk_access whitelist remove <identifiant>` | Retire un identifiant de la liste blanche, en gardant son niveau de priorité s'il en a un |
| `omk_access whitelist list [page]` | Liste la liste blanche |
| `omk_access whitelist refused` | Les 20 identifiants refusés les plus récents, gardés 30 minutes |
| `omk_access queue status` | État, nombre en attente, places prises et total |
| `omk_access queue on` | Active la file |
| `omk_access queue off` | Coupe la file |
| `omk_access queue list [page]` | Liste les joueurs en attente |
| `omk_access priority <identifiant> <niveau> [libellé]` | Donne un niveau à un identifiant ; `none` retire le niveau |
| `omk_access priority list [page]` | Liste les fiches qui ont un niveau |
| `omk_access storage copy` | Copie les fiches du KVP vers MySQL (console du serveur seulement, voir Stockage MySQL) |
| `omk_access storage pending` | Liste les écritures en attente dans le journal du KVP, 20 au plus (console du serveur seulement) |
| `omk_access storage pending replay <nombre>` | Envoie le journal dans des tables MySQL vides (voir Écritures en attente sur des tables vides) |
| `omk_access storage pending drop <nombre>` | Efface le journal sans l'envoyer (même section) |
| `omk_access storage pending drop-unreadable <nombre>` | Efface seulement les clés illisibles du journal (même section) |

Un identifiant est `license:` suivi de 40 caractères hexadécimaux, `discord:` suivi de 17 à 20 chiffres, ou `steam:` suivi de 15 caractères hexadécimaux. Il est stocké en minuscules. Les genres acceptés viennent de `omk_access_identifiers`. Il y a 1000 fiches au plus.

## En jeu

Avec `omk_ui` lancé, un joueur qui a `omk_access.admin` (ou, avec le pont ESX, un groupe de `omk_access_admin_groups`) trouve une entrée Accès dans le menu radial du kit (F1 par défaut), avec trois écrans :

- Liste blanche : l'interrupteur, la liste, les tentatives refusées et le formulaire d'ajout d'un identifiant. Chaque ligne ouvre la fiche du joueur : sur la liste blanche ou non, niveau (un cycle entre aucun et les niveaux, du plus bas au plus haut), date d'ajout, et suppression de la fiche.
- Priorités : les fiches qui ont un niveau, et le formulaire pour en ajouter une.
- File d'attente : l'interrupteur, un bouton d'actualisation et les joueurs en attente, en lecture seule.

Chaque requête est revérifiée sur le serveur, limitée en débit pour chaque joueur, et écrite dans la console avec qui a changé quoi. Un joueur sans le droit ne voit rien.

## Limites

- Arrêtée ou en redémarrage, la ressource ne filtre rien : la liste et la file ne fonctionnent que pendant que `omk_access` tourne. Entre l'arrêt et le démarrage, tout le monde peut se connecter.
- Si les données stockées sont illisibles, ou si la ressource n'a pas pu démarrer correctement, les connexions sont refusées plutôt qu'acceptées, sauf pour les joueurs avec `omk_access.bypass`. Répare le stockage, puis relance la ressource.
- Activer la liste blanche, ou retirer une entrée, n'expulse pas un joueur déjà connecté.
- Quand `omk_ui` redémarre, la barrière, la file et la console ne s'en aperçoivent pas. Les écrans se ferment, et l'entrée Accès revient quand le kit est de nouveau prêt. Si `omk_ui` est absent au démarrage du script client, les écrans restent coupés et le client écrit une ligne : utilise la console, ou relance `omk_access` une fois le kit lancé.
- La file n'existe qu'en mémoire, voir File d'attente.

## Lire le code

Lis-le dans cet ordre, côté serveur et côté client :

1. `src/shared` : les vocabulaires, les limites, et les types et schémas des échanges réseau, partagés par les deux côtés.
2. `domain` (`src/server/domain`, `src/client/domain`) : les règles, en TypeScript pur, sans FiveM, sans horloge ni hasard : admission, identifiants, niveaux, et ordre, arrivée et rythme de la file.
3. `application` (`src/server/application`, `src/client/application`) : les cas d'usage et les ports (interfaces) dont ils ont besoin, sans aucun adaptateur.
4. `infrastructure` (`src/server/infrastructure`, `src/client/infrastructure`) : les adaptateurs vers FiveM, le KVP, la console, le kit et l'horloge ; les convars, la commande de console et la barrière de connexion y sont. Lis ces groupes de fichiers par fonction :
   - Pont ESX : `framework-config.ts` (ses convars), `esx-bridge.ts` (l'adaptateur ; le port `FrameworkBridge` est dans `application/ports.ts` ; avec `none`, aucun pont n'est construit), `compose-framework.ts` (la composition), `admin-status-signal.ts` (serveur : demande à chaque client de redemander son statut après la composition et sur `esx:playerLoaded`/`esx:setGroup` ; client : l'écouteur), et côté application `connecting-groups.ts` et `connecting-group-lookup.ts` (le niveau gardé pendant qu'un joueur se connecte). `domain/group-names.ts` et `domain/group-levels.ts` lisent les deux convars de groupes, et `domain/level-pairs.ts` est le lecteur commun des paires `nom:niveau` (`level-pairs-config.ts` les lit dans une convar et avertit une fois). `domain/setting-keywords.ts` tient le mot `none`.
   - Stockage MySQL : `storage-kind.ts` (la convar), `open-repository.ts` (le choix et l'attente d'oxmysql), `oxmysql-client.ts` (l'adaptateur), `mysql-repository.ts` avec le dossier `mysql` (tables, lignes, requêtes, journal d'écritures et file d'écritures ordonnée), `storage-copy.ts` avec `storage-freeze.ts` et `storage-command.ts` (la copie depuis le KVP), `kvp-key-watch.ts` (la ligne quand une recherche du KVP a pu être coupée).
   - Journal sur tables vides : `start-state.ts` (l'état fixé au démarrage : `pendingOnEmptyTables`, `pendingUnreadable`), `mysql-repository.ts` avec `mysql/read-tables.ts` et `mysql/kvp-holds-data.ts` (ce qui le décide au démarrage), `pending-command.ts` (les commandes `storage pending`), `pending-list.ts` (la liste) et `pending-journal-lines.ts` (les lignes du journal d'écriture), `mysql/pending-replay.ts` (le rejeu et l'effacement des clés), `pending-at-stop.ts` (le compte écrit à l'arrêt).
   - Rôles Discord : `domain/role-levels.ts` (les paires `rôle:niveau` et le niveau le plus fort), `discord-config.ts` (les trois convars, lues à chaque usage), `http-get.ts` (la requête GET, par le module `https` de Node), `discord-roles.ts` avec `discord-reply.ts` (l'appel, le cache et les pauses), `discord-status.ts` (la ligne de `status`), `application/discord-level-lookup.ts` (l'identifiant `discord:` vers un niveau), `application/connecting-level-lookup.ts` (les recherches de groupe et de Discord ensemble, 2 secondes au plus), `compose-levels.ts` (la composition) et `connection-level-wait.ts` (l'attente tenue à part de la barrière, pour qu'un arrêt la termine).
   - Carte de connexion : `application/queue/waiting-message.ts` (les textes et les données de la carte), `waiting-card.ts` (le rendu pur de l'Adaptive Card), `one-shot-deferral.ts` (l'affichage et son repli sur la phrase).
5. `main.ts` : la composition seule, sans aucune règle.

Deux points ne sont expliqués que par des noms dans le code :

- La source temporaire. Pendant `playerConnecting`, le joueur a une source temporaire, et la file indexe par elle les places qu'elle a admises. À `playerJoining`, FiveM ne donne cette source temporaire que comme argument (`oldId`, une chaîne), alors que la globale `source` est déjà la définitive. La barrière passe donc `Number(oldId)`. Avec la mauvaise source, chaque place admise resterait tenue les 3 minutes de la réserve au lieu d'être libérée aussitôt, et la file ferait entrer trop peu de joueurs.
- La barrière est posée la première. `composeServer` enregistre la barrière de connexion avant de construire quoi que ce soit d'autre. Tant que la composition n'a pas réussi, la barrière refuse toute connexion sauf celles qui ont `omk_access.bypass` ; si la composition échoue, elle écrit une ligne et la barrière continue de refuser. Une erreur pendant une vérification refuse aussi : rien ne laisse entrer un joueur par erreur.

## Commandes

Node et npm ne sont pas nécessaires sur l'hôte. Lance tout dans Docker. npm a besoin de `git` pour récupérer les dépendances OMK (dépendances GitHub étiquetées) : utilise donc l'image `node:22`, qui l'embarque. `--user` garde `node_modules` à ton nom au lieu de root :

```sh
docker run --rm --user $(id -u):$(id -g) -v "$PWD":/app -w /app -e HOME=/tmp node:22 sh -c 'npx -y npm@11.21.3 ci && npm run check'
```

`check` lance le lint, les vérifications de types, les tests avec un seuil de couverture de 95 %, la compilation des deux scripts, la garde du paquet et la vérification de version. `npm run release` lance `check`, puis écrit `release/omk_access-<version>.zip` :

```sh
docker run --rm --user $(id -u):$(id -g) -v "$PWD":/app -w /app -e HOME=/tmp node:22 sh -c 'npx -y npm@11.21.3 ci && npm run release'
```

## Licence

MIT, voir `LICENSE`.

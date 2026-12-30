---
title: Control Panel
description: The admin dashboard of a game server: live charts, players, messages, whitelist, restarts, weather, items and loot tables.
order: 20
---

The control panel is a dashboard for the admins of one game server. It shows how the server is doing and gives a control for every admin command, each running under that command's own permission. This page walks through its eight pages and explains how its actions are checked.

## Opening it

```text title="Chat command"
/cp
/controlpanel
```

The panel opens in its own window at route `/control-panel`. Typing the command again closes it.

On a phone or tablet, admins also have a **Control Panel** entry (the tools icon) on the round menu's wheel. It does the same as the command, and players who are not admins do not see it. The panel opens full screen there, with a **Back to game** button at the start of its top bar.

:::note It only works from the game
Opened straight from the address bar, the panel shows "This window opens from the game". Log in to the game as an admin and type `/cp`. See [Tools Overview](#/tools/overview/how-the-tool-windows-work).
:::

## Permission

Opening the panel needs the **admin role**. Guests are refused. No `tools.` permission is involved.

Inside the panel, every control stands for one admin command and is checked with that command's own rule, first by the panel code on the server and again by the command itself. The panel therefore gives nobody a power the chat command would refuse. A control you may not use is greyed out with the reason as its tooltip.

| Control | Command it runs | Permission |
| --- | --- | --- |
| Noclip, Stealth | `/noclip`, `/stealth` | Admin role |
| Summon, Go to | `/summon`, `/teleport` | `admin.summon` or `admin.*` |
| Respawn | `/respawn` | `admin.respawn` or `admin.*` |
| Revive | `/revive` | `admin.revive` or `admin.*` |
| Kill | `/kill` | `admin.kill` or `admin.*` |
| Kick | `/kick` | `admin.kick` or `admin.*` |
| Ban | `/ban` | `admin.ban` or `admin.*` |
| Unban | `/unban` | `admin.unban` or `admin.*` |
| Mute | `/mute` | `admin.mute` or `admin.*` |
| Unmute | `/unmute` | `admin.unmute` or `admin.*` |
| Reports page, Resolve | `/reports` | `admin.reports` or `admin.*` |
| Trades group on a player | `/trades` | `admin.trades` or `admin.*` |
| Auctions page, Cancel | none: the panel's own action | `admin.auction` or `admin.*` |
| Make admin, Remove admin | `/admin` | `server.admin` or `server.*` |
| Give item, Drop item, Spawn chest | `/give`, `/drop`, `/spawnchest` | `admin.items` or `admin.*` |
| See, give, take, set and clear permissions | `/permission` | `admin.permission` or `admin.*`, plus `permission.list`, `permission.add` or `permission.remove` (or `permission.*`) for the part used |
| Send message | `/broadcast` | `server.notify` or `server.*` |
| Whitelist switch, add and remove | `/whitelist` | `admin.whitelist` or `admin.*` |
| Subscription switches | `/subscription` | `admin.subscription` or `admin.*` |
| Subscription mode switch | none: the panel's own action | `admin.subscription` or `admin.*` |
| Subscription group on a player: give or take away | none: the panel's own action | `admin.subscription` or `admin.*` |
| Stripe card: save or remove the keys | none: the panel's own action | `admin.stripe` or `admin.*` |
| Schedule restart, Cancel restart | `/restart` | `server.restart` or `server.*` |
| Shut down | `/shutdown` | `server.shutdown` or `server.*` |
| Reload map | `/reloadmap` | `admin.reloadmap` or `admin.*` |
| Warp | `/warp` | `admin.warp` or `admin.*` |
| Change weather | `/weather` | `admin.weather` or `admin.*` |
| Loot tables | `/loottable` | `admin.loot` or `admin.*` |

The commands themselves are documented in [Admin Commands](#/engine/admin-commands).

## Layout

| Area | Contents |
| --- | --- |
| Navigation | The eight pages, grouped as Overview, People and Operations, with who is logged in at the foot |
| Top bar | The page name and a status pill for the server |
| Banner | A line shown when something needs attention |
| Page | Cards for the page in view |

The status pill reads one of:

| Pill | Meaning |
| --- | --- |
| Running | The server is keeping up |
| Running behind | Server lag is 30 ms or more |
| Struggling | Server lag is 60 ms or more |
| Restart scheduled | A restart countdown is running |
| Not answering | No answer from the server for about 16 seconds |
| Connecting | Waiting for the first answer |
| No access | The server refused this account |

The panel refreshes itself regularly.

## Dashboard

**Over time** holds three charts with a range selector: Last hour, 6 hours, 24 hours.

| Chart | Shows |
| --- | --- |
| Players online | How many players were connected |
| Server lag | How late the server's work is running, in milliseconds |
| Memory in use | Memory of the server process |

When the server's work is held up for a second or more, the game server samples what it runs for the next 30 seconds and writes one warning to its log: how often it was held up and for how long at most, the functions the time went to (`Busiest`), the timers or handlers that started them (`Started by`), and the memory in use. It does this at most once every 15 minutes. Loading while the server starts is not counted: the event loop is watched from the moment players can join.

**Server insights** shows how hard the game server is working and what went wrong:

| Part | Shows |
| --- | --- |
| Event loop delay | How late the event loop ran its work on average since the last reading, in milliseconds, with a tag that says whether it keeps up. The event loop is the one thread that runs the game, so when it is late everything on the server is. |
| Longest delay | The longest one piece of work kept everything else waiting since the last reading, in milliseconds |
| Event loop delay (chart) | The average delay over the time picked above |
| Errors, Warnings | What the server wrote to its log since it started, the latest first. The same problem coming back is one line with a count. Each shows what happened with the cause under it; select it for all of it, with the calls it came through and when it was first seen. Passwords, keys, email and IP addresses are left out; the log file has the full text. |

In a cluster the figures are the busiest node's, each problem names its node, and the chart is of the node the panel is connected to.

**Who is online** breaks the current players down:

| Card | Shows |
| --- | --- |
| By map | Players per map. Pick a map to list the players on it. |
| By level | Players in each band of ten levels |
| By role | Admins, guests, and everyone else |

**Recent activity** lists what admins did through the panel.

:::note History lives in memory
The server takes a reading every 15 seconds. It keeps the last hour at that resolution, the last 24 hours at one reading a minute, and the last 100 actions. All of it starts again when the server restarts.
:::

In a cluster the panel covers every node of the realm: players and memory are added up, lag is the worst node's, and uptime is the oldest node's. Recent activity lists what admins did on any node. An action on a player reaches them on whichever node holds them, and the answer comes from that node.

## Players

A table of everyone online, with columns Player, Level, Map, Status and Online for. In a cluster it lists every node's players, with a Node column. Click a column to sort.

- The search field filters by name or map. Typing two or more characters also searches every account, so offline players appear, tagged Offline.
- The Show filter switches between All, Admins and Guests. A second filter limits the table to one map.
- Up and Down move through the rows. Enter or Space opens the player.

Picking a player opens a side panel with their facts (level, map, time online, connection id, or account number when offline) and seven groups.

| Group | Actions |
| --- | --- |
| Movement | Summon (bring them to you), Go to (take yourself to them), Respawn (send them to the respawn point, alive and at full health), Revive (bring them back to life where they are) |
| Moderation | Kill, Kick, Ban, Unban |
| Chat | Whether they are muted, until when, by whom and why. Mute with a reason and a length (10 minutes to 30 days, or until lifted), and Unmute. When open reports name the player, their count and a link to the Reports page. |
| Account | Make admin or Remove admin, and Permissions |
| Subscription | Whether they are subscribed, until when, and whether they pay through Stripe or were given it here. Give subscription until a day (or with no end date, leaving the day empty), and Take away. Shown to admins who hold `admin.subscription`. |
| Items | Give item: an item name with search, and an amount. It goes straight into their inventory, online or not. |
| Trades | The player's latest 20 completed trades, newest first: who each was with, when, what they gave and what they got. Shown to admins who hold `admin.trades`. |

Built in limits:

- Summon, Go to, Kick, Ban and Unban are off for yourself.
- Admins cannot be kicked or banned.
- Summoning an admin needs an extra right.
- Summon, Go to, Revive, Kill and Kick need the player to be online.

**Permissions** shows the player's permissions as tick boxes. "Save ticked" sets the list to what is ticked, "Clear all" removes every permission, and below them one permission can be given or taken away on its own. You can only give out permissions you hold yourself, and you cannot change your own.

**Subscription** changes apply at once, on whichever node the player is on: what needs a subscription locks or unlocks without them logging in again. A subscription given here ends at the end of the day picked, in your own time. Taking one away while Log In is locked disconnects the player. A player who pays through Stripe keeps paying: their next renewal subscribes them again and sets Stripe's dates, so cancel it in the Stripe dashboard to stop it.

To change a player's stats, inventory or quests, use the [Player Editor](#/tools/player-editor).

:::note A mute is silent
A muted player still sees their own messages and is not told. Nobody else receives them. The Chat group is shown to admins who hold `admin.mute`, `admin.unmute` or `admin.reports`.
:::

## Reports

What players have reported about each other, for admins who hold `admin.reports`. A count beside the page name shows how many are open.

**Open reports** lists them newest first: who is reported, the category, who reported them and when. Opening one shows:

| Part | Contents |
| --- | --- |
| Details | What the reporter typed, if anything |
| Facts | When it was sent, how many other open reports name the same player, and where each of the two players was |
| Chat | The reported player's latest lines that reached the reporter, with the time and channel of each |
| Act on the player | Mute for a chosen length (the reason is filled in as the report's number), Kick, Ban, and a button that opens the player on the Players page |
| Resolve | A note for the other admins, and the button that closes the report |

**Recently resolved** keeps the latest 50 closed reports with who closed each one and their note.

The reported player is never told about a report, and the list refreshes on its own when a report arrives or another admin resolves one.

## Auctions

Every listing in the auction house, for admins who hold `admin.auction` or `admin.*`. Without the permission the page shows a lock message.

| Part | Contents |
| --- | --- |
| Search | A box that matches the item name, a box that matches the seller's name (press Enter in either or select **Search**), and a state filter: active, sold, cancelled or expired |
| Table | ID, item, quantity, seller, price in gold, silver and copper, state, when it ends or was settled, and the buyer |
| Pager | **Previous** and **Next**, 50 listings to a page |
| Cancel | On active listings only. It asks first. |

Cancelling a listing here takes it down at once and mails the item back to its seller, together with the deposit. When a player cancels their own listing the deposit is forfeited; a staff cancel is the one that refunds it. The seller gets a mail notice if they are online. The list is read again after a cancel.

When a seller's character is deleted, their active listings end within a minute, as cancelled, and nothing is mailed: the item went with the character. Until then they are left out of the auction house, and a cancel here ends them the same way.

Settled listings stay in the table for 30 days, then are deleted.

## Communication

**Send a message** sends a notification to the screen of everyone it is addressed to.

| Field | Notes |
| --- | --- |
| Audience | Everyone, Everyone on your map, or Admins on your map |
| Message | Up to 500 characters |

**Recent messages** lists what was sent through the panel since the server started.

## Server

The nodes of a cluster are listed across the top. Under them, the cards sit in two columns, each only as tall as what it holds: Status, Creatures and Whitelist on the left, and Restart or shut down, Subscriptions and Stripe on the right. On a narrow window the columns stack.

| Card | Contents |
| --- | --- |
| Nodes | Shown in a cluster. Each node with its players, creatures awake, lag, memory and time running. A node tagged Not answering is shown from its last load report. |
| Status | State, time running, start time, players online with the peak, memory in use and server lag |
| Creatures | How many creatures exist, are awake and are in combat, the number of maps with creatures, and how long a typical, a slow and the slowest round of moving them takes |
| Whitelist | The on and off switch, and a username field with "Add to whitelist" and "Remove from whitelist" |
| Subscriptions | Shown when the server supports subscriptions. First, Subscription mode: switched off, nobody is locked out of anything and nobody can start a subscription, while players already subscribed can still manage or cancel theirs. The Stripe settings and the switches below it are kept as they are. Then one switch per part of the game, such as Log In, Chat or Trade: switched on, that part needs a subscription. The switches are off while Stripe is not set up. |
| Stripe | Shown to admins who hold `admin.stripe`. Which Stripe settings are in use: the ones saved here, or the gateway's own. Under that, side by side, the saved key's mode and last four characters, the webhook secret's last four, and the price id. Fields for the secret key, the webhook secret and the price id, with Save and Remove saved. |
| Restart or shut down | "Schedule restart" or "Cancel restart", and "Shut down". Each asks first, and says what happens after the server stops. |

Things to know:

- **Whitelist.** While it is on, only the names on it can log in. Players already online stay. Turning it on puts you on the list. The switch lasts until the server restarts: the `WHITELIST` setting decides how the server starts. See [Realm Whitelist](#/engine/realm-whitelist).
- **Restart.** Players get a 15 minute countdown, then everyone is disconnected and the server stops. Under Docker it is started again at once. Started by hand, it stays down until someone starts it.
- **Shut down.** Players are warned, and 5 seconds later everyone is disconnected, you included, and the server stops.
- **Stripe.** Saved keys replace the `STRIPE_` settings of the gateway's `.env` within 15 seconds, without a restart, and Remove saved goes back to them. Stripe is asked about the key and the price before anything is saved, so a wrong key, an unknown price or one that is not recurring is refused. A secret left empty keeps the one saved; the first save needs all three. The secrets are stored encrypted with a key made from `GATEWAY_GAME_SERVER_SECRET`, which the engine and the gateway must share, and are never shown again or written to a log.
- **In a cluster.** The whitelist, a restart and a shutdown apply to every node of the realm.

## World

| Card | Contents |
| --- | --- |
| Worlds | Every world, the weather it has now with its readings, and how many players are in it on every node. Your own world is marked. |
| Weather | The weather over the map you are on now, with its temperature, humidity, wind and how much rain or snow falls, and a control to change it |
| Reload a map | Reads a map again and sends it to everyone on it |
| Your character | Warp to another map, plus the Noclip and Stealth switches |

What a world is set to is not always what it has. A world set to `random` shows whichever weather the server settled on, and a world set to `weather_api` shows the last reading of the real place it follows. Both name the weather they have now, with what it is set to beside it. Temperatures are in Fahrenheit and wind in miles an hour, as the weather table keeps them. A clear sky has no readings.

- Warping puts you in the middle of the map you pick.
- Noclip lets you walk through anything that would stop you.
- Stealth hides you from players who are not admins.

Weathers themselves are made in the [Weather Editor](#/tools/weather-editor).

## Items and Loot

| Card | Contents |
| --- | --- |
| Drop an item | An item and an amount. It falls on the ground where you are standing. |
| Spawn a chest | A chest where you are standing, for any player to open |
| Loot tables | Create, change and delete the tables that chests and creatures drop from |

A chest is filled in one of two ways:

- **From a loot table.** The chest rolls what it holds from the table when it is opened.
- **With chosen items.** You list the rows yourself, each with an item, the fewest and most that drop, and a chance in percent.

Each row of a loot table has an item, the fewest and most that drop, a chance in percent and a quality (common, uncommon, rare, epic or legendary). The same tables can be edited in the dedicated [Loot Editor](#/tools/loot-editor).

## Confirmations

Anything that cannot be taken back asks first: kick, ban, kill, the admin role, permission changes, taking a subscription away, removing the saved Stripe settings, restart, shutdown, cancelling an auction and deleting a loot table.

## Packets

| Packet | Direction | Purpose |
| --- | --- | --- |
| `TOGGLE_CONTROL_PANEL` | Server to client | Open or close the panel window |
| `CONTROL_PANEL_LOAD` | Client to server | Ask for the current state. The first request is full, later ones only ask for what is new. |
| `CONTROL_PANEL_DATA` | Server to client | Status, players, worlds, readings and activity |
| `CONTROL_PANEL_QUERY` | Client to server | A list read on request: players, items, permissions, loot tables, reports, auctions, and one player's mute |
| `CONTROL_PANEL_RESULTS` | Server to client | The answer to a query |
| `CONTROL_PANEL_ACTION` | Client to server | Run one action, such as `player.kick` or `server.broadcast` |
| `CONTROL_PANEL_RESULT` | Server to client | What the command answered and how things now stand |

If no answer arrives for an action within about 15 seconds, the panel reports "The server is not answering".

## Tips

- Keep the panel on the Dashboard during an event or a load test. Server lag is the first number to move when a realm is in trouble.
- Use the By map card to find where players are before you reload a map or change its weather.
- Schedule restarts instead of shutting down. The countdown gives players time to finish what they are doing.
- The Recent activity list is an audit trail only until the next restart. Copy anything you need to keep.

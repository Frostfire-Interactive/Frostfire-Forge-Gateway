---
title: Packet Types
description: The packet type registry, with every packet name, its direction and purpose, how packets are built, sent and dispatched, and how a plugin adds its own.
order: 180
---

Every message between the client and the game server is a packet with a `type`. This page lists every type in the registry, says which way each one travels, and explains how packets are built, sent and dispatched, and how a plugin adds one.

The transport underneath (WebTransport streams, datagrams and frame batching) is covered on the [Networking](#/engine/networking) page.

## The registry

`src/socket/types.ts` exports one object, `packetTypes`, that maps each packet name to its string value.

```ts title="src/socket/types.ts"
export const packetTypes: PacketType = {
  PING: "PING",
  PONG: "PONG",
  CONNECTION_COUNT: "CONNECTION_COUNT",
  // ...
  CREATURE_TARGETED: "CREATURE_TARGETED",
};
```

The registry has one job in the engine: the receiver builds the set of valid incoming types from its values and rejects anything else. Handlers and builders use the plain strings.

:::note One value has a trailing space
The entry `EQUIPMENT` holds the value `"EQUIPMENT "`, with a space at the end. The builder sends `"EQUIPMENT"` without it, and that packet only travels from server to client, so nothing is affected. Compare against the string, not the registry value, when handling it.
:::

## Packet shape

A packet sent by the client is JSON text:

```ts title="types.d.ts"
declare interface Packet {
  type: string;
  data: PacketData;
  id: Nullable<string>;
  useragent: Nullable<string>;
  language: Nullable<string>;
  publicKey: Nullable<string>;
  chatDecryptionKey: Nullable<string>;
}
```

Only `type` and `data` matter to almost every handler. `data` can be any JSON value, including `null`.

```json title="A client packet"
{ "type": "QUEST_ACCEPT", "data": { "npcId": 1, "questId": 1 } }
```

A packet sent by the server has the same two fields:

```json title="A server packet"
{ "type": "NOTIFY", "data": { "message": "Welcome back." } }
```

Movement is the exception. Positions are sent from the server as compact binary frames, not JSON, see [Movement frames](#/engine/packet-types/movement-frames).

## Building packets

`src/modules/packet.ts` turns text into bytes and back. It keeps one `TextEncoder` and one `TextDecoder` for the whole process because encoding sits on the hottest path in the engine.

```ts title="src/modules/packet.ts"
const packet = {
  decode(data: ArrayBuffer) {
    return decoder.decode(data);
  },
  encode(data: string) {
    return encoder.encode(data);
  },
};

export default packet;
```

`src/socket/packet_manager.ts` exports `packetManager`, an object with one builder function per outgoing packet. A builder takes the payload and returns an array of encoded frames, ready to send.

```ts title="src/socket/packet_manager.ts"
notify: (data: any) => {
  return [
    packet.encode(JSON.stringify({ type: "NOTIFY", data })),
  ] as any[];
},
```

Builders return an array so a single call can produce more than one frame. Nearly all of them return exactly one.

| Builder | Use |
|---------|-----|
| `packetManager.notify({ message })` | A notification line for one player |
| `packetManager.custom(object)` | Encodes any object as it is. The object must carry its own `type` |
| `packetManager.moveXY(data)` | One binary movement frame |
| `packetManager.batchMoveXY(list)` | One binary frame holding many movements |

## Sending packets

Inside the receiver, and inside plugin handlers, packets go out through `sendPacket`:

```ts title="src/socket/receiver.ts"
function sendPacket(wt: any, packets: any[]) {
  if (!wt || !wt.send || wt.readyState !== 1) {
    return;
  }
  // ...
  packets.forEach((packet) => {
    wt.send(packet);
  });
}
```

| Way to send | Delivery | Used for |
|-------------|----------|----------|
| `sendPacket(wt, packets)` | Reliable and ordered | Anything that must arrive: chat, inventory, quest updates, notifications |
| `wt.sendBestEffort(frame)` | A datagram that may be lost | Updates that repeat, so a lost one heals itself: stat regeneration, projectiles, cast bars for onlookers |
| `broadcastToAOI(player, packets)` in `src/socket/aoi.ts` | Reliable, to everyone who can see the player | Things nearby players must see. See [AOI and Layers](#/engine/aoi-and-layers) |
| `topicBus.publish(topic, frame)` in `src/socket/topics.ts` | Reliable, to every connection subscribed to the topic | Server-wide fan-out |
| `topicBus.publishBestEffort(topic, frame)` | Datagram, to every subscriber | Loss-tolerant fan-out such as `CONNECTION_COUNT` |

```ts title="Sending from a plugin"
import { packetManager } from "@engine/socket/packet_manager";

for (const frame of packetManager.notify({ message: "The gates are open." })) {
  player.wt.send(frame);
}
```

## How the receiver dispatches

Every incoming message passes through `onTransportMessage` in `src/socket/server.ts` and then `packetReceiver` in `src/socket/receiver.ts`.

In `server.ts`:

1. An empty message is ignored. The message is parsed as JSON once, and one that does not parse is logged and dropped.
2. If packet rate limiting is enabled and the client is over its limit, the packet is dropped and the client gets `RATE_LIMITED`.
3. The player's idle timestamp is refreshed. Any packet counts as activity.
4. `MOVEXY`, `STATS`, `SERVER_TIME` and `ANIMATION` are handed to the receiver at once. Every other type goes through the connection's backpressure queue.

In `receiver.ts`:

```ts title="src/socket/receiver.ts"
if (!validPacketTypes.has(type as unknown as string)) {
  return wt.close(1007, "Invalid packet type");
}

const currentPlayer = playerCache.get(wt.data.id) || null;

for (const interceptor of packetInterceptors) {
  if (interceptor(type, data, wt, currentPlayer)) {
    return;
  }
}

const pluginHandler = pluginHandlers.get(type);
if (pluginHandler) {
  await pluginHandler(wt, currentPlayer, data, sendPacket);
  return;
}

switch (type) {
  case "BENCHMARK": { /* ... */ }
  // one case per client packet
}
```

| Step | What happens |
|------|--------------|
| 1 | A message over the size limit closes the connection with code 1009. The limit is smaller before login and for an ordinary logged-in player. An admin, a player who holds any permission, and everyone on a benchmark server get the larger `webtransport.maxPayloadMB` from the settings |
| 2 | A packet with no `type` closes it with code 1007 |
| 3 | A `type` that is not in the valid set closes it with code 1007 |
| 4 | The sender's player is looked up. It is `null` until the client has logged in |
| 5 | Every plugin packet interceptor runs. One returning `true` ends the dispatch |
| 6 | A plugin handler registered for the type runs, and ends the dispatch |
| 7 | The built-in `switch` runs the engine's own handler. A valid type with no handler is logged as `Unknown packet type` |

Nearly every built-in handler begins with `if (!currentPlayer) return;`, so a client that has not logged in can only use the connection and login packets.

## All packet types

Direction is taken from the code: "To server" means the receiver has a handler for it, "To client" means the engine sends it, "Both" means both, and "Unused" means the name is in the registry but the engine neither handles nor sends it. Some unused types still have a builder in `packetManager` that nothing calls.

| Packet | Direction | Area | Purpose |
|--------|-----------|------|---------|
| `PING` | To server | Connection | Latency probe. Answered with `PONG` |
| `PONG` | Both | Connection | Answer to `PING`. A `PONG` from the client is echoed back as well |
| `CONNECTION_COUNT` | To client | Connection | Players online on every node of the realm, published to every subscriber |
| `RATE_LIMITED` | To client | Connection | The client sent too many packets and is being throttled |
| `BENCHMARK` | Both | Connection | Echo for load testing. The server adds `returned_timestamp` and sends it back |
| `DISCONNECT_MALIFORMED` | Unused | Connection | A builder exists (`packetManager.disconnect`) but nothing calls it |
| `LOGIN` | To server | Session | Asks for the session's login data |
| `LOGIN_SUCCESS` | To client | Session | Session id and the chat encryption key |
| `LOGIN_FAILED` | To client | Session | Authentication was refused |
| `AUTH` | To server | Session | The login token. Verified on the authentication worker pool |
| `LOGOUT` | To server | Session | Saves the player's location, logs out and closes the connection |
| `DISCONNECT` | To server | Session | Saves the player's location and clears the session id |
| `REGISTER` | Unused | Session | In the registry only |
| `CLIENTCONFIG` | Both | Session | Client settings: saved when sent by the client, delivered at login |
| `SERVER_TIME` | To client | Session | The server clock, for the time of day |
| `CONSOLE_MESSAGE` | Unused | Session | A builder exists (`packetManager.consoleMessage`) but nothing calls it |
| `LOAD_MAP` | To client | Map | Map metadata: name, size, tilesets, spawn, warps, graveyards, zones |
| `PRELOAD_MAP_CHUNKS` | To client | Map | Chunks for the client to load ahead of time |
| `CHUNK_DATA` | Unused | Map | A builder exists (`packetManager.chunkData`) but nothing calls it |
| `REQUEST_MAP_CHUNK` | Unused | Map | In the registry only |
| `RELOAD_CHUNK` | Unused | Map | In the registry only |
| `RELOAD_CHUNKS` | Unused | Map | A builder exists (`packetManager.reloadChunks`) but nothing calls it |
| `UPDATE_CHUNKS` | To client | Map | Chunks that changed |
| `MAP_REBASE` | To client | Map | Sent to players on a map after a save that changed its origin or bounds |
| `MAP_ZONES` | To client | Map | `{ mapName, zones }`: the new [zones](#/engine/zones) of a map after a map editor save, sent to every player on it |
| `MOVEXY` | To server | Movement | Start moving in a direction, or `"ABORT"` to stop. Positions come back as binary frames |
| `BATCH_MOVEXY` | Unused | Movement | In the registry only. Batched movement is sent as a binary frame, not as this type |
| `TELEPORTXY` | To server | Movement | An admin moves themself to a position |
| `ANIMATION` | Unused | Movement | A builder exists (`packetManager.animation`) but nothing calls it. Animations are sent as `SPRITE_SHEET_ANIMATION` |
| `SPAWN_PLAYER` | To client | Players | A player entered the client's area of interest |
| `LOAD_PLAYERS` | To client | Players | A batch of players to show, with a snapshot revision |
| `DESPAWN_PLAYER` | To client | Players | A player left the client's area of interest |
| `DISCONNECT_PLAYER` | Unused | Players | In the registry only. The name is used as a topic that connections subscribe to |
| `BATCH_DISCONNECT_PLAYER` | To client | Players | Several players to remove at once |
| `SELECTPLAYER` | Both | Players | Select the player at a position, or `{ username }` (a party frame clicked) the player of that name on the map, and the selection result. A name not on the map clears the selection |
| `TARGETCLOSEST` | To server | Players | Tab targeting: select the next enemy, with `current` (the target now) and `view` (left, top, right and bottom of the world on screen) |
| `INSPECTPLAYER` | Both | Players | Ask for, and receive, a player's details |
| `GET_ONLINE_PLAYERS` | To server | Players | An admin asks for the list of online players |
| `ONLINE_PLAYERS_LIST` | To client | Players | The list of online players |
| `STEALTH` | Both | Players | An admin toggles stealth, and the new state |
| `PLAYER_SIZE` | To client | Players | An admin changed the size they are drawn at with `/zoom` (`size`, 1 for the usual one) |
| `NOCLIP` | Both | Players | An admin toggles noclip, and the new state |
| `DRAG_PLAYER_START` | Both | Players | An admin picks a player up. Sent again every second while they are held, so a drag that is not heard of for 5 seconds ends by itself |
| `DRAG_PLAYER_STOP` | Both | Players | A dragged player is let go. From the server it has the position (`x`, `y`) they were put down at |
| `DRAG_UPDATE` | To server | Players | The new position of a dragged player |
| `MOUNT` | To server | Players | Mount or dismount |
| `CHAT` | Both | Chat | A local chat message. To clients it may carry `links`: entries (items and achievements together) named as `[Name]` in the message. Each has a `kind`: `"item"` entries carry the item's rarity and tooltip fields, `"achievement"` entries carry `id`, `name`, `description` and `icon` (a url). An item wins over an achievement of the same name; disabled achievements are not linked |
| `TYPING` | Both | Chat | A player started typing |
| `STOPTYPING` | Both | Chat | A player stopped typing |
| `COMMAND` | To server | Chat | A slash command, see [Admin Commands](#/engine/admin-commands) |
| `WHISPER` | To client | Chat | A private message. May carry `links` as `CHAT` does |
| `OFFICER_CHAT` | Both | Chat | A guild officer chat message: `{ message }` from the client. It is sent to the guild members whose rank may listen to officer chat, and needs a rank that may speak in it. May carry `links` as `CHAT` does |
| `PARTY_CHAT` | To client | Chat | A party chat message. With `system: true` it is a line from the game (an achievement earned), with no speaker, plus `who`, `achievement` and `achievementId` for the link. Player lines may carry `links` as `CHAT` does |
| `GUILD_CHAT` | Both | Chat | A guild chat message. With `system: true` it is a line from the game, with no speaker: an achievement earned, plus `who`, `achievement` and `achievementId` for the link, or the guild's message of the day at login, with `motd: true`. Player lines may carry `links` as `CHAT` does |
| `NOTIFY` | To client | Chat | A notification line |
| `STATS` | Unused | Stats | A builder exists (`packetManager.stats`) but nothing calls it. Stats are sent as `UPDATESTATS` |
| `UPDATESTATS` | To client | Stats | A change to a player's stats, with the damage or healing that caused it |
| `UPDATE_XP` | To client | Stats | XP, level and XP needed for the next level |
| `CURRENCY` | To client | Stats | The player's copper, silver and gold |
| `ATTACK` | Unused | Combat | In the registry only |
| `PROJECTILE` | To client | Combat | A projectile to draw from a caster to a target or a point. Its particles are names |
| `SPELL_PARTICLES` | To client | Combat | The particles that spells show, sent at login and when a spell is saved. Other packets carry only their names |
| `REVIVE` | To client | Combat | A player was restored to life, with their stats |
| `HOTBAR` | To server | Spells | Cast a spell at a target or a ground point |
| `CANCEL_SPELL` | To server | Spells | Cancel the cast in progress |
| `CAST_SPELL` | To client | Spells | A cast bar started, was interrupted or failed |
| `SPELL_LOCKOUT` | To client | Spells | The player's spells are locked for a duration |
| `SPELL_COOLDOWN` | To client | Spells | What is left of one spell's cooldown: `{ spell, remaining }`, in milliseconds. 0 when it is ready |
| `CANCEL_EFFECT` | To server | Spells | Remove one of the player's own buffs, that of an item included |
| `GROUND_AOE_CASTING` | To client | Spells | Preview circle of a ground spell being cast |
| `GROUND_AOE_SPAWN` | To client | Spells | A ground zone appeared |
| `GROUND_AOE_DESPAWN` | To client | Spells | A ground zone, or its preview, is gone |
| `LEARN_SPELL` | Unused | Spells | A builder exists (`packetManager.learnSpell`) but nothing calls it |
| `UNLEARN_SPELL` | Unused | Spells | A builder exists (`packetManager.unlearnSpell`) but nothing calls it |
| `SAVE_HOTBAR` | To server | Spells | Save the hotbar layout |
| `LOAD_HOTBAR` | Unused | Spells | A builder exists (`packetManager.loadHotBar`) but nothing calls it |
| `PLAYER_DIED` | To client | Death | The player died. Carries the corpse position |
| `RELEASE_SPIRIT` | To server | Death | Release to the graveyard as a ghost. Inside a dungeon copy it revives the player where the last boss was killed instead (at the entrance when none was), or at their dungeon portal when the dungeon no longer exists |
| `PLAYER_GHOST` | To client | Death | A player became, or stopped being, a ghost |
| `REVIVE_OFFER` | To client | Death | A ghost may revive at its corpse, with the corpse position. Also sent with `revoked` to withdraw the offer |
| `CONFIRM_REVIVE` | To server | Death | Accept the revive at the corpse |
| `CONFIRM_GRAVEYARD_REVIVE` | To server | Death | Revive at the graveyard with resurrection sickness |
| `LOAD_SKELETONS` | To client | Death | The skeletons to show on the map |
| `ADD_SKELETON` | To client | Death | A skeleton appeared |
| `REMOVE_SKELETON` | To client | Death | A skeleton is gone |
| `NPC_INTERACT` | To server | Quests | Talk to an NPC |
| `NPC_GOSSIP` | To client | Quests | An NPC's dialogue and its list of quests. `vendor: true` when the NPC also sells things, `innkeeper: true` when it keeps an inn, `trainer: true` when it teaches a profession |
| `USE_ITEM` | To server | Items | Use a consumable from the bags: `{ item }`. Answered with the player's bags and stats, an `ITEM_COOLDOWN` for one that restores, and `EFFECTS` for one that gives an effect, or with a notification saying why not. The home item starts a cast instead (`CAST_SPELL` with the item's name) |
| `ITEM_COOLDOWN` | To client | Items | `{ kind, remaining, total }` in milliseconds. `kind` is `consumable` (the cooldown shared by all consumables that restore) or `home` (the home item's own). Sent when one starts, and what is left of each at login |
| `COOLDOWNS_RESET` | To client | Items | Every cooldown of the player is over: spells, the spell lockout and both item cooldowns. No data. Sent by the `/cooldowns` admin command |
| `MAP_MARKERS` | To client | Maps | `{ map, markers }`: what the map the player is on marks, each `{ kind, x, y, name }` in map pixels. `kind` is `inn`, `merchant`, `cave`, `house`, `dungeon`, `entrance` or `exit`. An inn or a merchant is marked on the warp that leads into the map its innkeeper or vendor is on (the middle of the warp's top edge), or where the NPC stands when it is in a world. A cave is a warp from one world into another. A house is a warp from a world into any other map. A dungeon is a portal on a world that is linked to a dungeon, with the portal's name; both maps draw it as a blue swirl, or as a green one when the marker has `raid: true`, and the world map writes its name at every zoom. On a dungeon's own map, an entrance is the portal players come in by, which leads back out, and an exit a way out that opens when the dungeon is cleared; both maps draw them as the same swirl, green in a raid. Sent again to everyone in a copy when its exit opens. The minimap draws a pin for each inn, merchant and cave; the world map draws `house.png` on each house and `cave.png` on each cave. Sent on login and on entering a map, and to everyone when an innkeeper or a vendor is added, saved or deleted |
| `WORLD_MAP` | To client | Maps | `{ map, places, zones, picture, parent, bosses }`: what the world map of the player's map shows beside its own tiles. `places` are `{ name, x, y, size }` in map pixels, `size` being `large`, `medium` or `small`. `zones` says whether zone names and borders are drawn. `picture` is `{ width, height, version }` when one was uploaded, else null; the client loads it from the asset server's `/worldmap-picture`. `parent` is the world a dungeon is in, else null. Sent with `MAP_MARKERS`, and to everyone on the map when an admin saves it `bosses` are a dungeon's bosses, `{ name, x, y, dead, sprite }`: the map draws each one's head and helmet from `sprite`. Sent again to everyone in the copy when a boss dies. |
| `PARTY_PLACES` | Both | Parties | To server: ask where the party is, no data; asked while the world map is open. To client: `{ members, every }`. Each member is `{ name, spots }`, with a spot `{ map, x, y }` on the map they are on and, in a dungeon or a building, on the way into it. `every` is how soon to ask again in milliseconds, 0 for not at all |
| `SET_HOME` | To server | Items | Make an innkeeper's inn the player's home: `{ npcId }`. The player has to be alive and next to it |
| `VENDOR_OPEN` | To server | Vendors | Ask to see what an NPC sells: `{ npcId }`. Talking to a vendor that has no quests for the player does the same |
| `VENDOR_BUY` | To server | Vendors | Buy from the vendor's stock: `{ npcId, item, quantity }` |
| `VENDOR_SELL` | To server | Vendors | Sell an item for its sell price: `{ npcId, item, quantity }`. No quantity sells all that is spare |
| `VENDOR_BUYBACK` | To server | Vendors | Buy back one of the player's latest sales: `{ npcId, index }`, counted from 0 with the last sale first |
| `VENDOR_STOCK` | To client | Vendors | `{ npcId, name, items, buyback }`: each stocked item with its details and its `price` in copper, and what the player can buy back. Opens the vendor window, and is sent again after every deal |
| `VENDOR_CLOSED` | To client | Vendors | The player may no longer deal with the vendor: `{ message }` |
| `AUCTION_OPEN` | To server | Auction house | Open the auction house at an auctioneer: `{ npcId }`. Answered with `AUCTION_LIST`, page 1. Talking to an auctioneer (`NPC_INTERACT`) does the same |
| `AUCTION_SEARCH` | To server | Auction house | `{ npcId, text?, type?, quality?, sort?, page? }`. `text` is trimmed and cut to 64 characters, `type` and `quality` take `"all"` for no filter, and `sort` is `"price"` (the default), `"unit"`, `"time"` or `"name"`. A bad `page` counts as 1. Answered with `AUCTION_LIST` |
| `AUCTION_POST` | To server | Auction house | List an item: `{ npcId, item, quantity, price, hours }`. `price` is `{ gold, silver, copper }` for the whole stack and `hours` is 2, 6, 12 or 24. Answered with `AUCTION_ANSWER`, and on success with fresh `INVENTORY` and `CURRENCY` |
| `AUCTION_BUY` | To server | Auction house | Buy a whole listing: `{ npcId, id }`. Answered with `AUCTION_ANSWER`, and on success with `INVENTORY`, `CURRENCY` and `MAIL_NOTICE` |
| `AUCTION_MINE` | Both | Auction house | To the server: `{ npcId }`, ask for the player's own active listings. To the client: `{ rows }`, soonest to end first |
| `AUCTION_CANCEL` | To server | Auction house | Take down one of the player's own listings: `{ npcId, id }`. The item comes back by mail. Answered with `AUCTION_ANSWER` |
| `AUCTION_LIST` | To client | Auction house | `{ npcId, rows, page, pages, rules }`: one page of 50 listings. `rules` is the terms in force, `{ cutPercent, depositPercent, depositMinCopper, priceMaxGold }`, for the client's deposit and cut preview and its price limit; `priceMaxGold` is the highest price actually enforced. Each row is `{ id, item, quantity, price, unit, seller, band, own }`, where `own` is true when the player shown it is the seller, and `item` is the item's details with its `quantity`, `price` is the whole stack's and `unit` one item's (rounded down), both as `{ gold, silver, copper }`, and `band` is `"short"`, `"medium"` or `"long"` for the time left |
| `AUCTION_ANSWER` | To client | Auction house | `{ ok, message }`: what became of a post, buy or cancel, and the refusal when the player may not use the auction house (not an auctioneer, too far away, trading, dead, or a guest). A request over the rate limit is answered `{ ok: false, message: "You are doing that too fast." }`. A subscription lock answers with `NOTIFY` instead |
| `QUEST_LOG` | To client | Quests | The whole quest log, sent at login |
| `QUEST_LOG_ENTRY` | To client | Quests | One log entry was added or removed |
| `QUEST_PROGRESS` | To client | Quests | Objective counts changed |
| `QUEST_OFFER` | To client | Quests | A quest the player can look at and accept |
| `QUEST_INCOMPLETE` | To client | Quests | A quest in progress, with current counts |
| `QUEST_TURN_IN_OFFER` | To client | Quests | A quest ready to turn in |
| `QUEST_COMPLETED` | To client | Quests | A turn-in succeeded, with the rewards |
| `QUEST_ERROR` | To client | Quests | A quest request was refused, with a code and message |
| `QUEST_MARKERS` | To client | Quests | The marker to draw above each NPC |
| `QUEST_PLACES` | Both | Quests | To server: the tracked quests to mark (`questIds`). To client: each one's places, by objective (`objectives`) and where the NPCs that end it stand (`turnIn`) |
| `QUEST_SELECT` | To server | Quests | Pick one quest from an NPC's list |
| `QUEST_ACCEPT` | To server | Quests | Accept a quest |
| `QUEST_DECLINE` | To server | Quests | Decline an offer. No server-side effect |
| `QUEST_ABANDON` | To server | Quests | Abandon a quest |
| `QUEST_TURN_IN` | To server | Quests | Turn in a quest, with the chosen reward |
| `ADD_FRIEND` | To server | Social | Send a friend request |
| `REMOVE_FRIEND` | To server | Social | Remove a friend |
| `UPDATE_FRIENDS` | To client | Social | The friends list |
| `IGNORE_PLAYER` | To server | Social | Ignore a player, by the id of one in sight or by username |
| `UNIGNORE_PLAYER` | To server | Social | Stop ignoring a player |
| `UPDATE_IGNORES` | To client | Social | The names the player ignores, sent at login and after each change |
| `REPORT_PLAYER` | To server | Social | Report a player to the admins, with a category and optional details |
| `TRADE_REQUEST` | To server | Social | Ask a nearby player to trade, by the id of one in sight. They get an `INVITATION` with the action `TRADE_REQUEST` |
| `TRADE_OFFER` | To server | Social | The sender's whole side of their trade: `{ items: [{ name, quantity }], coins: { gold, silver, copper } }` |
| `TRADE_ACCEPT` | To server | Social | Accept the trade as it stands. When both have, the offers change hands |
| `TRADE_CANCEL` | To server | Social | End the trade with nothing exchanged |
| `TRADE_STATE` | To client | Social | The trade as it stands for this player: `{ partner, mine, theirs, accepted: { mine, theirs }, acceptIn }`. Sent to both after every change |
| `TRADE_CLOSED` | To client | Social | The trade ended: `{ completed, message }` |
| `UPDATE_ONLINE_STATUS` | To client | Social | A friend, party member or guild member came online or went offline. The client takes a contact's status from this packet alone, never from who it sees |
| `INVITATION_RESPONSE` | To server | Social | Accept or decline a friend, party or guild invitation. The action `RAID_CONVERT` is the party leader answering the offer to turn a full party into a raid group (it times out after 60 seconds). The action `SUMMON_STONE` is the target of a summoning stone answering whether to come (it times out after 60 seconds and counts as declined) |
| `INVITE_PARTY` | To server | Social | Invite a player to the party |
| `REMOVE_PARTY` | Unused | Social | In the registry only |
| `UPDATE_PARTY` | To client | Social | The party's members |
| `KICK_PARTY_MEMBER` | To server | Social | Remove a member from the party |
| `LEAVE_PARTY` | To server | Social | Leave the party |
| `INVITE_GUILD` | To server | Social | Invite a player to the guild |
| `CREATE_GUILD` | To server | Social | Create a guild |
| `UPDATE_GUILD` | To client | Social | The guild as the player's rank may see it: name, members, message of the day, ranks, the roster with notes, and the player's own rank |
| `KICK_GUILD_MEMBER` | To server | Social | Remove a member from the guild |
| `LEAVE_GUILD` | To server | Social | Leave the guild |
| `DISBAND_GUILD` | To server | Social | Disband the guild |
| `GUILD_PROMOTE` | To server | Social | Move a lower-ranked member up one rank: `{ username }` |
| `GUILD_DEMOTE` | To server | Social | Move a lower-ranked member down one rank: `{ username }` |
| `GUILD_SET_MOTD` | To server | Social | Set the guild's message of the day: `{ motd }` |
| `GUILD_SET_NOTE` | To server | Social | Set a member's note: `{ username, note, officer }`. `officer: true` sets the officer note |
| `GUILD_ADD_RANK` | To server | Social | The guild leader adds a rank below the lowest: `{ name }` |
| `GUILD_EDIT_RANK` | To server | Social | The guild leader renames a rank or changes its permissions: `{ index, name, permissions }` |
| `GUILD_DELETE_RANK` | To server | Social | The guild leader removes the lowest rank. Refused while a member holds it |
| `GUILD_TRANSFER_LEADER` | To server | Social | The guild leader hands the guild to another member: `{ username }` |
| `INVENTORY` | To client | Inventory | The whole inventory and its slot count |
| `ADD_INVENTORY_ITEM` | To client | Inventory | An item was added, or its quantity grew |
| `REMOVE_INVENTORY_ITEM` | To client | Inventory | An item was removed |
| `DELETE_ITEM` | To server | Inventory | Destroy an item |
| `SAVE_INVENTORY_SLOTS` | To server | Inventory | Save which slot each item sits in |
| `SAVE_INVENTORY_CONFIG` | To server | Inventory | Save the inventory window's layout |
| `EQUIP_ITEM` | To server | Inventory | Equip an item |
| `UNEQUIP_ITEM` | To server | Inventory | Unequip an item |
| `EQUIPMENT` | To client | Inventory | What the player has equipped |
| `BAGS` | To client | Inventory | The player's bags |
| `BAG_EQUIP` | To server | Inventory | Equip a bag |
| `BAG_UNEQUIP` | To server | Inventory | Unequip a bag |
| `COLLECTABLES` | To client | Inventory | The player's collectables, mounts included |
| `ADD_COLLECTABLE` | Unused | Inventory | A builder exists (`packetManager.addCollectable`) but nothing calls it |
| `REMOVE_COLLECTABLE` | Unused | Inventory | A builder exists (`packetManager.removeCollectable`) but nothing calls it |
| `LOOT_SPAWN` | To client | Loot | A loot drop appeared on the ground |
| `LOOT_DESPAWN` | To client | Loot | A loot drop is gone |
| `LOAD_LOOT` | To client | Loot | The loot drops on the map |
| `PICKUP_LOOT` | To server | Loot | Pick up one drop |
| `BATCH_PICKUP_LOOT` | To server | Loot | Pick up several drops |
| `LOOT_CHEST_SPAWN` | To client | Loot | A loot chest appeared |
| `LOOT_CHEST_DESPAWN` | To client | Loot | A loot chest is gone |
| `OPEN_LOOT_CHEST` | To server | Loot | Open a chest |
| `LOOT_CHEST_CONTENTS` | To client | Loot | What a chest holds, each with its item's details for the tooltip |
| `TAKE_CHEST_ITEMS` | To server | Loot | Take chosen items from a chest |
| `TAKE_ALL_CHEST_ITEMS` | To server | Loot | Take everything from a chest |
| `CREATURE_SPAWN` | To client | Creatures | A creature entered view |
| `CREATURE_DESPAWN` | To client | Creatures | A creature left view |
| `CREATURE_MOVE` | To client | Creatures | A creature moved |
| `CREATURE_STATE` | To client | Creatures | A creature's AI state and current victim |
| `CREATURE_HEALTH` | To client | Creatures | A creature's health |
| `CREATURE_COMBAT_TEXT` | To client | Creatures | Floating combat text: damage, immune, interrupted |
| `CREATURE_TAP` | To client | Creatures | Who has tagged a creature |
| `CREATURE_LOOTABLE` | To client | Creatures | A corpse has loot for this player |
| `CREATURE_LOOT` | To server | Creatures | Open a creature's corpse |
| `CREATURE_LOOT_CONTENTS` | To client | Creatures | What the corpse holds, each with its item's details for the tooltip |
| `CREATURE_LOOT_TAKE` | To server | Creatures | Take loot from a corpse |
| `LOOT_RECEIVED` | To client | Creatures | An item or money the player received, with its quality and icon, for the loot list on the screen |
| `CREATURE_XP` | To client | Creatures | XP gained from a kill |
| `CREATURE_CAST` | To client | Creatures | A creature started casting. An ability with marked ground also sends `areas`, each `{ shape, size, width, x, y, angle, follows }` in map pixels, and its `warning`: the client draws the marks while the cast runs and shows the warning. `shape` is `circle`, `ring`, `cone`, `line`, `sight` or `share`; `follows` is the id of the player a mark stays on, else null |
| `CREATURE_CAST_END` | To client | Creatures | A creature's cast ended |
| `CREATURE_GROUND` | To client | Creatures | Ground a creature left burning, or the end of it: where it is, its shape and size, and how long it lasts |
| `CREATURE_AURAS` | To client | Creatures | The effects active on a creature |
| `CREATURE_TARGETED` | To client | Creatures | The creature that tab targeting selected |
| `CREATURE_DEBUG_SUBSCRIBE` | To server | Creatures | Turn the creature debug overlay on or off. Needs creature editor access |
| `CREATURE_DEBUG` | To client | Creatures | Debug overlay data: radii and threat |
| `CREATE_NPC` | Unused | NPCs | A builder exists (`packetManager.createNpc`) but nothing calls it. NPCs are sent with `LOAD_NPCS` |
| `LOAD_NPCS` | To client | NPCs | A batch of NPCs to show. `subname` is the title under an NPC's name, or null |
| `WEATHER` | To client | Weather | The weather of the world the player is in |
| `CHANGE_WEATHER` | To client | Weather | The weather changed |
| `LIGHTNING` | To client | Weather | A lightning flash |
| `TORNADOES` | To client | Weather | `{ map, tornadoes: [{ id, x, y }] }`: where each tornado on the player's map is. Sent repeatedly while there are any, and once with none when the last has gone |
| `TOGGLE_TILE_EDITOR` | To client | Map editor | Open or close the map editor |
| `SAVE_MAP` | To server | Map editor | Save map changes (chunks, and when changed graveyards, warps and `zones`), with the editor's `saveId`. Needs `server.admin` or `server.*` |
| `MAP_SAVE_RESULT` | To client | Map editor | The answer to every `SAVE_MAP`: `{ saveId, mapName, ok }`, with the `saveId` the save came with. The editor clears its unsaved marks only when `ok` is true |
| `EDITOR_OPEN` | To server | Map editor | An admin opened the editor on this map |
| `EDITOR_CLOSE` | To server | Map editor | An admin closed the editor |
| `EDITOR_TILE_EDIT` | Both | Map editor | Live tile edits, relayed to other admins editing the same map |
| `EDITOR_LAYER_LOCK` | Both | Map editor | A layer was locked or unlocked, relayed to other admins |
| `EDITOR_SYNC_READY` | To client | Map editor | Unsaved edits were replayed and the editor is in sync |
| `CREATE_MAP` | To server | Map editor | Make a new blank map or world: `{ name, kind, width, height, infinite, tilesets }`. The admin is moved onto it. Needs `server.admin` or `server.*` |
| `CREATE_MAP_FAILED` | To client | Map editor | A new map was refused: `{ message }` |
| `SAVE_TILE_SOUNDS` | To server | Map editor | Save the footstep sounds set on tiles: `{ changes }`. Needs `server.admin` or `server.*` |
| `TILE_SOUNDS` | To client | Map editor | Every footstep sound set on tiles: `{ tilesets }`. Sent to everyone online after a save |
| `SAVE_TILE_FOOTPRINTS` | To server | Map editor | Save the footprints of tiles: `{ changes: [{ tileset, ids, print }] }`, `print` being `{ style, color, opacity, fade }` or `null` for none. Needs `server.admin` or `server.*` |
| `TILE_FOOTPRINTS` | To client | Map editor | Every footprint set on tiles: `{ tilesets: { "<tileset>": { "<tile id>": { style, color, opacity, fade } } } }`. Sent at login and to everyone online after a save |
| `TOGGLE_PARTICLE_EDITOR` | To client | Particle editor | Open or close the particle editor |
| `SAVE_PARTICLE` | To server | Particle editor | Save a particle |
| `DELETE_PARTICLE` | To server | Particle editor | Delete a particle |
| `RENAME_PARTICLE` | To server | Particle editor | Rename a particle |
| `LIST_PARTICLES` | To server | Particle editor | Ask for the list of particles. Answered with `PARTICLE_LIST` |
| `TEST_PARTICLE` | To server | Particle editor | Preview a particle in the world. Nearby players get `TEST_PARTICLE_EVENT` |
| `PARTICLE_UPDATED` | To client | Particle editor | A particle changed |
| `TOGGLE_NPC_EDITOR` | To client | NPC editor | Open or close the NPC editor |
| `LIST_NPCS` | To server | NPC editor | Ask for the NPCs on the current map |
| `NPC_LIST` | To client | NPC editor | The NPCs on the current map, with the quests, sprites, items and professions (`[{ id, name, ranks }]`) to pick from |
| `ADD_NPC` | To server | NPC editor | Create an NPC |
| `SAVE_NPC` | To server | NPC editor | Save an NPC |
| `DELETE_NPC` | To server | NPC editor | Delete an NPC |
| `MOVE_NPC` | To server | NPC editor | Move an NPC |
| `NPC_UPDATED` | To client | NPC editor | An NPC was created or changed |
| `NPC_REMOVED` | To client | NPC editor | An NPC was deleted |
| `TOGGLE_QUEST_EDITOR` | Both | Quest editor | Open the quest editor |
| `QUEST_EDITOR_DATA` | Both | Quest editor | Ask for, and receive, the editor's data |
| `QUEST_EDITOR_SEARCH` | To server | Quest editor | Search from the editor |
| `QUEST_EDITOR_RESULTS` | To client | Quest editor | Search results |
| `QUEST_EDITOR_SAVE` | To server | Quest editor | Save a quest |
| `QUEST_EDITOR_DELETE` | To server | Quest editor | Delete a quest |
| `QUEST_EDITOR_RESULT` | To client | Quest editor | Whether a save or delete worked |
| `QUEST_EDITOR_UPDATED` | To client | Quest editor | Quest definitions changed |
| `QUEST_EDITOR_CLOSE` | To server | Quest editor | The editor was closed |
| `TOGGLE_ITEM_EDITOR` | To client | Item editor | Open or close the item editor |
| `ITEM_EDITOR_LIST` | To server | Item editor | Ask for the editor's data |
| `ITEM_EDITOR_DATA` | To client | Item editor | The editor's data |
| `ITEM_EDITOR_SEARCH` | To server | Item editor | Ask for the items, all of them or those a search finds |
| `ITEM_EDITOR_RESULTS` | To client | Item editor | Those items |
| `ITEM_EDITOR_SAVE` | To server | Item editor | Save an item |
| `ITEM_EDITOR_DELETE` | To server | Item editor | Delete an item |
| `ITEM_EDITOR_RESULT` | To client | Item editor | Whether a save or delete worked |
| `ITEM_EDITOR_UPDATED` | To client | Item editor | The item list changed |
| `TOGGLE_MOUNT_EDITOR` | To client | Mount editor | Open or close the mount editor |
| `MOUNT_EDITOR_LIST` | To server | Mount editor | Ask for every mount |
| `MOUNT_EDITOR_DATA` | To client | Mount editor | Every mount, and the icons |
| `MOUNT_EDITOR_SAVE` | To server | Mount editor | Add or change a mount |
| `MOUNT_EDITOR_DELETE` | To server | Mount editor | Delete a mount |
| `MOUNT_EDITOR_RESULT` | To client | Mount editor | Whether a save or delete worked, with every mount |
| `MOUNT_EDITOR_UPDATED` | To client | Mount editor | Another admin changed the mounts |
| `TOGGLE_CUTSCENE_EDITOR` | To client | Cutscene editor | Open or close the cutscene editor |
| `CUTSCENE_EDITOR_LIST` | To server | Cutscene editor | Ask for every scene and the editor's lists |
| `CUTSCENE_EDITOR_DATA` | To client | Cutscene editor | Every scene, and the NPCs, weather, particles, sounds, quests and maps |
| `CUTSCENE_EDITOR_SAVE` | To server | Cutscene editor | Add or change a scene |
| `CUTSCENE_EDITOR_DELETE` | To server | Cutscene editor | Delete a scene |
| `CUTSCENE_EDITOR_RESULT` | To client | Cutscene editor | Whether a save or delete worked |
| `CUTSCENE_EDITOR_RESOLVE` | To server | Cutscene editor | Check a scene and fill in how its actors look, for the preview |
| `CUTSCENE_EDITOR_RESOLVED` | To client | Cutscene editor | The scene, filled in |
| `CUTSCENE_EDITOR_PLAY` | To server | Cutscene editor | Play a saved scene to the editor's user |
| `CUTSCENE_EDITOR_GOTO` | To server | Cutscene editor | Go to a place in the world |
| `CUTSCENE_EDITOR_UPDATED` | To client | Cutscene editor | Another admin changed the scenes |
| `CUTSCENE_PLAY` | To client | Cutscenes | Play a scene |
| `CUTSCENE_STOP` | To client | Cutscenes | End the scene being played |
| `CUTSCENE_STARTED` | To server | Cutscenes | The scene is ready and has begun on the client |
| `CUTSCENE_END` | To server | Cutscenes | The scene finished on the client, or the player skipped it |
| `TOGGLE_SPELL_EDITOR` | To client | Spell editor | Open or close the spell editor |
| `SPELL_EDITOR_LIST` | To server | Spell editor | Ask for the editor's data |
| `SPELL_EDITOR_DATA` | To client | Spell editor | The editor's data, effect type rules included |
| `SPELL_EDITOR_SEARCH` | To server | Spell editor | Search spells |
| `SPELL_EDITOR_RESULTS` | To client | Spell editor | Search results |
| `SPELL_EDITOR_SAVE` | To server | Spell editor | Save a spell |
| `SPELL_EDITOR_DELETE` | To server | Spell editor | Delete a spell |
| `SPELL_EDITOR_LEARN` | To server | Spell editor | Teach a saved spell to the admin's own character, to try it out |
| `SPELL_EDITOR_RESULT` | To client | Spell editor | Whether a change worked |
| `SPELL_EDITOR_UPDATED` | To client | Spell editor | The spell list changed |
| `TOGGLE_WEATHER_EDITOR` | To client | Weather editor | Open or close the weather editor |
| `WEATHER_EDITOR_LIST` | To server | Weather editor | Ask for the editor's data |
| `WEATHER_EDITOR_DATA` | To client | Weather editor | The editor's data |
| `WEATHER_EDITOR_SAVE` | To server | Weather editor | Save a weather |
| `WEATHER_EDITOR_DELETE` | To server | Weather editor | Delete a weather |
| `WEATHER_EDITOR_RESULT` | To client | Weather editor | Whether a change worked |
| `WEATHER_EDITOR_UPDATED` | To client | Weather editor | The weather list changed |
| `TOGGLE_WORLD_MAP_EDITOR` | To client | World map editor | Open or close the world map editor |
| `WORLD_MAP_EDITOR_LIST` | To server | World map editor | Ask for the maps |
| `WORLD_MAP_EDITOR_DATA` | To client | World map editor | Every map, with what it is, the way into it, its places, picture and size, and the worlds with their zones |
| `WORLD_MAP_EDITOR_SAVE` | To server | World map editor | Save a map's places, its zones switch and, when it changed, its picture (base64, or null to take it away) |
| `WORLD_MAP_EDITOR_RESULT` | To client | World map editor | Whether a save worked, and the maps as they then stand |
| `WORLD_MAP_EDITOR_UPDATED` | To client | World map editor | Another admin changed a world map |
| `CHARACTER_REQUIRED` | To client | Login | The account has no character yet: the client goes to the character page. See [Class Editor](#/tools/class-editor). |
| `TOGGLE_CLASS_EDITOR` | To client | Class editor | Open or close the class editor |
| `CLASS_EDITOR_LIST` | To server | Class editor | Ask for the editor's data |
| `CLASS_EDITOR_DATA` | To client | Class editor | The editor's data |
| `CLASS_EDITOR_SAVE` | To server | Class editor | Save a class |
| `CLASS_EDITOR_DELETE` | To server | Class editor | Delete a class |
| `CLASS_EDITOR_SAVE_SUBCLASS` | To server | Class editor | Save a subclass. `id` is null for a new one, and `class_id` names its class |
| `CLASS_EDITOR_DELETE_SUBCLASS` | To server | Class editor | Delete a subclass: `{ id }` |
| `CLASS_EDITOR_RESULT` | To client | Class editor | Whether a change worked |
| `CLASS_EDITOR_UPDATED` | To client | Class editor | The class list changed |
| `TOGGLE_DUNGEON_EDITOR` | To client | Instance editor | Open or close the [Instance Editor](#/tools/instance-editor) (for `/de`, `/dungeoneditor`, `/poe` and `/portaleditor`) |
| `DUNGEON_EDITOR_LIST` | To server | Instance editor | Ask for the editor's data |
| `DUNGEON_EDITOR_DATA` | To client | Instance editor | The editor's data |
| `DUNGEON_EDITOR_SAVE` | To server | Instance editor | Save a dungeon |
| `DUNGEON_EDITOR_DELETE` | To server | Instance editor | Delete a dungeon |
| `DUNGEON_EDITOR_RESULT` | To client | Instance editor | Whether a change worked |
| `DUNGEON_EDITOR_UPDATED` | To client | Instance editor | The dungeon list changed |
| `MAP_OBJECT_OPTIONS` | To server | Map editor | Ask for the dungeons and loot tables the chest and dungeon portal pickers offer. Needs `server.admin` or `server.*` |
| `MAP_OBJECT_OPTIONS_DATA` | To client | Map editor | `{ dungeons, lootTables }`, each a list of `{ id, name }` |
| `DUNGEON_SETTINGS` | Both | Dungeons | The difficulties and the raid size that count for the player, their party's when they are in one: `{ dungeon, raid, size, options, mayChange }`. `options` is `{ dungeon, raid, sizes }`, with each difficulty as `{ mode, label }`, and `mayChange` is false for whoever does not lead their party. Sent at login and when it changes; the client asks for it when the party does |
| `DUNGEON_SETTINGS_SET` | To server | Dungeons | Change some of them: `{ dungeon, raid, size }`, each optional. Refused to party members who do not lead, and while anyone in the party is inside a dungeon or raid |
| `WINDOW_PICTURES` | To client | Group finder, battlegrounds | Sent at login, so the client loads the map pictures of both windows before one is opened: `{ grounds, dungeons }`. Each of `grounds` is `{ map, objectives }` with the `x`, `y` and `head` of each objective, each of `dungeons` is `{ map, x, y }`, and `map` is `{ name, width, height }` in px |
| `FINDER_OPEN` | To server | Group finder | Ask for the group finder's window. Answered with `FINDER_OFFER` and `FINDER_BOARD`, which is then sent again when it changes |
| `FINDER_CLOSE` | To server | Group finder | The window was closed: no more `FINDER_BOARD` |
| `FINDER_OFFER` | To client | Group finder | What the player can queue and be listed for: `{ roles, role, party, canQueue, modes, dungeons, abilities }`. `canQueue` is why they cannot, or null; `modes` is a list of `{ mode, label }`, with `lfg` first; each dungeon or raid is `{ id, name, type, levels, slots, filled, refused, modes, bosses, picture }`. `slots` is how many of each role its group has, `filled` those of the party, and `refused` why the party cannot queue for it, or null. `picture` is the place on its map that stands for it. Each boss is `{ name, subname, level, type, head, abilities }`, and what each ability does is in `abilities` by its name |
| `FINDER_JOIN` | To server | Group finder | Queue for Easy: `{ role, dungeon }`. The server checks both again. One dungeon or raid at a time |
| `FINDER_REFILL` | To server | Group finder | The leader of an Easy group looks for a replacement |
| `FINDER_LEAVE` | To server | Group finder | Leave the queue |
| `FINDER_READY` | To server | Group finder | Answer the ready check: `{ match, ready }` |
| `FINDER_ENTER` | To server | Group finder | Go inside the dungeon of the player's Easy group again |
| `FINDER_STATUS` | To client | Group finder | Where the player stands, sent when it changes and at login: `{ queue, check, group }`, each null when it does not apply. Each names the dungeon and counts the roles (`slots`, `filled`, `ready`), never a player. `group.entrance` is `{ map, x, y, place }`, marked on the maps, and null for Easy |
| `FINDER_LIST` | To server | Group finder | Be listed for one dungeon or raid at a difficulty: `{ as, role, mode, dungeon }`, with `as` either `player` or `group`. A new listing replaces the old one |
| `FINDER_UNLIST` | To server | Group finder | Remove the listing |
| `FINDER_ASK` | To server | Group finder | Request an invitation to a listed group, or take the request back: `{ group, role, on }` |
| `FINDER_REPLY` | To server | Group finder | The leader of a listed group answers a request: `{ name, accept }` |
| `FINDER_INVITE` | To server | Group finder | Invite a listed player to the party: `{ name }`. They get the usual party invitation |
| `FINDER_BOARD` | To client | Group finder | Who is listed: `{ mine, groups, players, asks }`. `mine` is the player's own listing or null, and `asks` the requests to the group they lead |
| `BATTLE_OPEN` | To server | Battlegrounds | Ask for the battlegrounds window. Answered with `BATTLE_OFFER` |
| `BATTLE_OFFER` | To client | Battlegrounds | What the player can queue for: `{ battlegrounds, party, canQueue, wins, losses, kills, deaths }`. Each battleground has its `map` (`{ name, width, height }` in px, or null) and `objectives`, a list of `{ kind, count, worth, every, x, y, head }`: the kinds of places there are, how many, the reinforcements one is worth and where the first of them is. Rewards are never sent ahead of the battle. `canQueue` is why they cannot queue at all, or null |
| `BATTLE_CLOSE` | To server | Battlegrounds | The window was closed: no more `BATTLE_WAITING` |
| `BATTLE_WAITING` | To client | Battlegrounds | How many wait for each battleground, sent when it changes to whoever has the window open |
| `BATTLE_JOIN` | To server | Battlegrounds | Queue for every battleground of the player's level, with the party if they lead one. Which one they get is random |
| `BATTLE_LEAVE` | To server | Battlegrounds | Leave the queue |
| `BATTLE_ANSWER` | To server | Battlegrounds | Enter the battle that is ready, or not: `{ enter }` |
| `BATTLE_QUIT` | To server | Battlegrounds | Leave the battle |
| `BATTLE_FLAG` | To server | Battlegrounds | Use the flag of a place the player stands at: `{ place }`. The server checks the distance and who holds it |
| `BATTLE_WATCH` | To server | Battlegrounds | Start or stop getting the score: `{ on }` |
| `BATTLE_STATUS` | To client | Battlegrounds | Where the player stands, sent when it changes and at login: `{ queue, invite, inBattle }` |
| `BATTLE_DETAILS` | To client | Battlegrounds | What the battleground is about, sent when the player comes in: `{ id, name, description, teamSize, reinforcements, sides, map, objectives }` |
| `BATTLE_STATE` | To client | Battlegrounds | The battle the player is in, or null: `{ id, name, map, phase, side, leftMs, riseMs, sides, places, gates, reach }` |
| `BATTLE_MATES` | To client | Battlegrounds | Where everyone on the player's side is: a list of `{ n, x, y, d }` (name, position, 1 when dead) |
| `BATTLE_NEWS` | To client | Battlegrounds | A line for the middle of the screen: `{ text, color }` |
| `BATTLE_SCORE` | To client | Battlegrounds | What each player has done, while the score is open |
| `BATTLE_RESULT` | To client | Battlegrounds | The battle is over: `{ winner, won, pay }`. `pay` is `{ earned, coins, items, mailed }`, each item `{ name, quantity, info }` |
| `LIVE_BATTLE_LIST` | To server | Instance editor | Ask for the battles that run: `{ watch }`, the id of the one to be shown, or null. Asked again every few seconds; whoever stops for 15 seconds is shown no more. Checks the permission every time |
| `LIVE_BATTLE_SPECTATE` | To server | Instance editor | Go onto the map of a battle to watch it, hidden: `{ battle, beside }`, its id and the player to arrive at, or null for the middle. `{ battle: null, watch }` ends it and keeps the battle `watch` on the tab. |
| `LIVE_BATTLE_DATA` | To client | Instance editor | The battles that run: `{ battles }`, each `{ id, name, sides }` |
| `LIVE_BATTLE_VIEW` | To client | Instance editor | The battle that is watched, once a second: `{ battle, map, score, news, players, leaders }` |
| `LIVE_BATTLE_RESULT` | To client | Instance editor | Why nothing can be shown: `{ ok, errors }` |
| `BATTLEGROUND_EDITOR_LIST` | To server | Instance editor | Ask for the battlegrounds and what their form offers |
| `BATTLEGROUND_EDITOR_DATA` | To client | Instance editor | The answer |
| `BATTLEGROUND_EDITOR_SAVE` | To server | Instance editor | Save a battleground |
| `BATTLEGROUND_EDITOR_DELETE` | To server | Instance editor | Delete a battleground |
| `BATTLEGROUND_EDITOR_RESULT` | To client | Instance editor | Whether a change worked |
| `DUNGEON_PORTAL_PREVIEW` | To server | Dungeons | Ask what a portal on the player's map leads to: `{ portal }` (its name). Sent once per portal with Mirror other side on, the first time it is drawn |
| `DUNGEON_PORTAL_PREVIEW_DATA` | To client | Dungeons | `{ portal, map, x, y, tilewidth, tileheight, tilesets, color }`: the far place (a dungeon's entrance, a teleport's place, or the player's saved spot for an exit) in pixels and its map's tilesets, drawn inside the portal, and the `#rrggbb` colour the portal is drawn in. `map` is `null` when there is nothing to draw |
| `DUNGEON_PORTAL_PEEK` | To server | Dungeons | `{ portal, on }`: start or stop the live feed of a portal the player is within 200 pixels of (two at most) |
| `DUNGEON_PORTAL_PEEK_DATA` | To client | Dungeons | `{ portal, players: [{ i, x, y, d, m }], looks: [{ i, s }] }`: the players on the far side, up to 30 times a second when they change, relative to the far place; `s` is a player's sprites, sent once per player and look. Players only, from the viewer's own or party's copy, on the same node |
| `MAP_PORTALS` | To client | Portal editor | `{ mapName, portals }`: a map's portals after a save on the Instance Editor's Portals tab or a dungeon link. Sent to the players on that map |
| `PORTAL_EDITOR_LIST` | To server | Portal editor | Ask for the portals of the player's map |
| `PORTAL_EDITOR_DATA` | To client | Portal editor | `{ map, portals, dungeons, maps, here, nameMax, sizeMin, sizeMax }` |
| `PORTAL_EDITOR_SAVE` | To server | Portal editor | Create or change a portal: `{ original, map, name, mirror, destination, target, position, size, atMe }` (`map`: the map it stands on, else the editor's) |
| `PORTAL_EDITOR_DELETE` | To server | Portal editor | Delete a portal: `{ name }` |
| `PORTAL_EDITOR_RESULT` | To client | Portal editor | `{ ok, errors, fields, name, notes, action, data }` |
| `SUMMON_STONE_EDITOR_LIST` | To server | Summoning stone editor | Ask for the summoning stones of the player's map |
| `SUMMON_STONE_EDITOR_DATA` | To client | Summoning stone editor | `{ map, stones, here, nameMax, refused }`; `refused` is why stones cannot be placed on this map (a dungeon's map or a copy), or `null` |
| `SUMMON_STONE_EDITOR_SAVE` | To server | Summoning stone editor | Create or change a stone: `{ original, name, position: { x, y }, glowColor, atMe }` |
| `SUMMON_STONE_EDITOR_DELETE` | To server | Summoning stone editor | Delete a stone: `{ name }` |
| `SUMMON_STONE_EDITOR_RESULT` | To client | Summoning stone editor | `{ ok, errors, fields, name, action, data }`; `fields` keys are `name`, `position.x`, `position.y` and `glowColor` |
| `MAP_SUMMONING_STONES` | To client | Summoning stones | `{ mapName, stones }`: a map's summoning stones after a save on the Instance Editor's Summoning stones tab. Sent to the players on that map |
| `SUMMON_STONE_TOUCH` | To server | Summoning stones | `{ name, target }`: the player clicked or tapped the stone of that name on their map, with the username of the party member they have targeted (left out when nobody is). The server checks the range (48 pixels of its foot) and runs the summon from there: a first touch with a target starts the summoner's 30 second cast, a second member's touch the 5 second cast. See [Summoning stones](#/player-guide/parties/summoning-stones) |
| `DUNGEON_PORTALS_CHANGED` | To client | Dungeons | `{}`: a dungeon was saved or deleted. Sent to every player in the region; the client drops its portal previews and asks for them again |
| `MAILBOXES` | To client | Mail | `{ map, mailboxes: [{ id, x, y }], iconUrl }`: where the mailboxes of the player's map stand. Sent with `MAP_MARKERS`, and again when an admin changes the map's mailboxes |
| `MAIL_OPEN` | To server | Mail | Open the mail window. The player has to be alive and at a mailbox |
| `MAIL_INBOX` | To client | Mail | `{ mail, postage, itemsMax, subjectMax, bodyMax }`: the player's mail. Opens the mail window, or brings it up to date |
| `MAIL_SEND` | To server | Mail | Send a mail. Refused while trading |
| `MAIL_SENT` | To client | Mail | Whether a mail was sent: `{ ok, message }` |
| `MAIL_TAKE` | To server | Mail | Take from a mail: `{ mailId, part }`. `part` is `"all"`, `"coins"` or the index of an item |
| `MAIL_READ` | To server | Mail | Mark a mail read: `{ mailId }` |
| `MAIL_DELETE` | To server | Mail | Delete a mail: `{ mailId }` |
| `MAIL_RETURN` | To server | Mail | Send a mail back to its sender: `{ mailId }` |
| `MAIL_NOTICE` | To client | Mail | `{ unread }`: how many mails are unread |
| `MAIL_CLOSED` | To client | Mail | The player may no longer use the mailbox: `{ message }` |
| `TOGGLE_MAILBOX_EDITOR` | To client | Mailbox editor | Open or close the mailbox editor |
| `MAILBOX_EDITOR_LIST` | To server | Mailbox editor | Ask for the editor's data |
| `MAILBOX_EDITOR_DATA` | To client | Mailbox editor | The editor's data |
| `MAILBOX_EDITOR_SAVE` | To server | Mailbox editor | Save a map's mailboxes |
| `MAILBOX_EDITOR_DELETE` | To server | Mailbox editor | Give a map's mailboxes back to its inns |
| `MAILBOX_EDITOR_RESULT` | To client | Mailbox editor | Whether a change worked |
| `MAILBOX_EDITOR_UPDATED` | To client | Mailbox editor | Another admin changed a map's mailboxes |
| `GATHER` | To server | Gathering | Do what a node is for: `{ nodeId }` |
| `GATHER_NODE_SPAWN` | To client | Gathering | Nodes coming into view: `{ nodes: [{ id, x, y, item, icon, size, reach }] }` |
| `GATHER_NODE_DESPAWN` | To client | Gathering | Nodes gone or out of view: `{ ids }` |
| `CRAFT_STATIONS` | To client | Crafting | `{ map, stations: [{ x, y, station }], kinds: [{ id, label, spriteUrl, size }], range }`: where the crafting stations of the player's map stand, how each kind is drawn and how near (px) one has to be. Sent with `MAILBOXES`, and again when an admin changes them |
| `CRAFT_OPEN` | To server | Crafting | Open a station: `{ station }`. The player has to be alive and near one of that kind |
| `CRAFT_RECIPES` | To client | Crafting | `{ station, label, recipes, countMax }`: the recipes the player knows there, each with `materials` (all a craft takes, what its activity uses up too), `have` (held of each), `level` and `underLevel` (the character level its activity needs), `craft_ms` (all its bars together), `missingTools`, `canMake`, `color`, `profession`, and the `iconUrl` and `quality` of what it makes. Opens the crafting window, or brings it up to date |
| `CRAFT_MAKE` | To server | Crafting | Make something: `{ recipeId, count, station }`. `station` is empty for a recipe made anywhere |
| `CRAFT_STOP` | To server | Crafting | Stop what is being made (no data) |
| `CRAFT_PROGRESS` | To client | Crafting | `{ recipeId, done, count, ms, active }`: how far it is. `active` is false once it has ended |
| `CRAFT_RESULT` | To client | Crafting | How a craft went: `{ ok, message }` |
| `PROFESSIONS_LIST` | To server | Professions | Ask for the player's professions (no data) |
| `PROFESSIONS` | To client | Professions | `{ professions, recipes, teaches, starts, primaryMax, countMax }`: each profession with its `rank`, `skill`, `cap`, `nextRank` and `starts` (its activities done anywhere: `[{ id, name, wait }]`, `wait` in ms), `starts` beside them for those no profession has at all, every recipe the player knows, and what each recipe item asks for (`[{ recipe, profession, skill }]`). Sent at login and when any of it changes |
| `PROFESSION_DROP` | To server | Professions | Give up a profession: `{ professionId }` |
| `TRAINER_OPEN` | To server | Professions | Open a trainer's window: `{ npcId }`. The player has to be alive and near it |
| `TRAINER_OFFERS` | To client | Professions | `{ npcId, name, profession, skill, cap, range, offers }`, each offer `{ kind, id, name, iconUrl, cost, state, reason, needs }`. `kind` is `rank` or `recipe`, `state` is `available`, `locked` (with the `reason`) or `known`. `needs` is all it asks for, met or not: `[{ text, met }]` |
| `TRAINER_LEARN` | To server | Professions | Buy an offer: `{ npcId, kind, id }`. Answered with `TRAINER_OFFERS` |
| `TOGGLE_PROFESSION_EDITOR` | To client | Profession editor | Open or close the [profession editor](#/tools/profession-editor) (no data) |
| `PROFESSION_EDITOR_LIST` | To server | Profession editor | Ask for the editor's data |
| `PROFESSION_EDITOR_DATA` | To client | Profession editor | The editor's data: every record of every part, the items with their icons, the creatures with their types and levels, the animations to pick from, the defaults and the limits |
| `PROFESSION_EDITOR_SAVE_RECIPE`, `PROFESSION_EDITOR_SAVE_PROFESSION`, `PROFESSION_EDITOR_SAVE_STATION_KIND`, `PROFESSION_EDITOR_SAVE_RULE`, `PROFESSION_EDITOR_SAVE_AREA` | To server | Profession editor | Create or change a record. With no `id` it is a new one |
| `PROFESSION_EDITOR_DELETE_RECIPE`, `PROFESSION_EDITOR_DELETE_PROFESSION`, `PROFESSION_EDITOR_DELETE_STATION_KIND`, `PROFESSION_EDITOR_DELETE_ACTIVITY`, `PROFESSION_EDITOR_DELETE_RULE`, `PROFESSION_EDITOR_DELETE_AREA` | To server | Profession editor | Delete a record: `{ id }`. Refused while something uses it, recipes excepted |
| `PROFESSION_EDITOR_ADD_ACTIVITY` | To server | Profession editor | Give a profession an activity: `{ profession_id, from, activity_id, original }`. `from` is `existing`, `copy` (both with `activity_id`), `original` (with its name: `gathering`, `fishing` or `crafting`) or `blank`. With `profession_id: null` the new one is only made |
| `PROFESSION_EDITOR_SAVE_ACTIVITY` | To server | Profession editor | Change an activity there is |
| `PROFESSION_EDITOR_RESET_ACTIVITY` | To server | Profession editor | Put an original back to how it played at first: `{ id }` |
| `PROFESSION_EDITOR_REMOVE_ACTIVITY` | To server | Profession editor | Take an activity out of a profession: `{ profession_id, activity_id }` |
| `PROFESSION_EDITOR_SPLIT_ACTIVITY` | To server | Profession editor | Give a profession its own copy of an activity it shares, and move its rule sets and recipes to it: `{ profession_id, activity_id }` |
| `PROFESSION_EDITOR_PREVIEW_AREA` | To server | Profession editor | Where nodes of an area as typed would stand |
| `PROFESSION_EDITOR_PREVIEW_SPOTS` | To client | Profession editor | The preview: `{ spots, wanted, note }` |
| `PROFESSION_EDITOR_SAVE_STATIONS` | To server | Profession editor | Save the stations of a map: `{ map, stations: [{ x, y, station }] }` |
| `PROFESSION_EDITOR_RESULT` | To client | Profession editor | Whether a change worked: `{ ok, errors, fields, id, notes, action, data }`. `fields` says what is wrong by field, and `id` names the record that was made or changed |
| `PROFESSION_EDITOR_UPDATED` | To client | Profession editor | Someone else saved: `{ by }` |
| `TILE_USE` | To server | Activities | Use a marked tile: `{ x, y, activity? }` in px. `activity` is the id picked from `TILE_CHOICES` |
| `TILE_CHOICES` | To client | Activities | The tile can be used for more than one activity the player can do: `{ x, y, options: [{ id, name }] }`. Answered with `TILE_USE`. For a dead creature it has `creature`, its id, in place of `x` and `y`, and is answered with `BODY_USE` |
| `CREATURE_USES` | To client | Activities | What can be done on a dead creature: `{ id, uses: [{ activity, name, verb, reach, profession, barred? }] }`. `barred`: something about the body keeps this player from it now, and `BODY_USE` is answered with what. Sent when it changes; with no `uses` there is nothing |
| `BODY_USE` | To server | Activities | Do something on a dead creature: `{ id, activity? }`. `activity` is the id picked from `TILE_CHOICES` |
| `ACTIVITY_START` | To server | Activities | Begin an activity done anywhere: `{ activity }`, its id |
| `TIMING_BAR` | To client | Activities | A timing bar as it goes, for the player alone. A round: `{ state: "round", text, round, at, size, cross, ms, hits, need, left, last }`, with the middle and width of the zone as shares of the bar. The end: `{ state: "end", ok, last }` |
| `TIMING_PRESS` | To server | Activities | The player pressed: `{ round, ms }`, `ms` after the round was shown. One press counts for each round |
| `LINE_REEL` | To server | Activities | The player began reeling in what bit (no data). Without it soon after the bite it gets away |
| `LINE_LAND` | To server | Activities | What bit has been reeled to the shore (no data) |
| `LINE_CANCEL` | To server | Activities | The line was reeled in with nothing on it: take it in (no data) |
| `LINE` | To client | Activities | A player's line, for everyone who sees them: `{ id, state, x?, y?, staff?, reel?, item?, icon?, quality? }`. `state` is `cast` (the bobber lands at `x`, `y`; `staff`: the line hangs from a casting staff, `reel`: the shortest a reel takes in ms), `bite`, `reel` (the reel began), `escape` (it got away: the bobber comes up, the line stays out), `catch` (it is pulled out: `item`, `icon`, `quality`) or `end` |
| `ACTIVITY_TILES` | To client | Activities | Which tiles are marked, and for what: `{ tilesets: { "<tileset>": { "<tile id>": [<activity id>] } }, activities: { "<id>": { name, verb, reach, line } } }`. Sent at login, and to everyone online after marks, activities or rule sets change |
| `TILE_ACTIVITY_LIST` | To server | Map editor | Ask for the Activities tab's data (no data). Without `server.admin` or `server.*` there is no answer |
| `TILE_ACTIVITY_SAVE` | To server | Map editor | Mark tiles: `{ changes: [{ tileset, ids, activity, mark }] }`, `mark` being `{ rule, zones }` (`rule: null`: only in zones) or `null` to unmark them. All of it is saved, or none. Needs `server.admin` or `server.*` |
| `TILE_ACTIVITY_DATA` | To client | Map editor | Every mark, the activities done on tiles or anywhere and their rule sets in words: `{ marks: [{ tileset, id, activity, rule, zones }], activities: [{ id, name, where }], rules: [{ id, name, activity, profession, gives, tools }], grounds }`. `grounds` is the rule set each old fishing ground became |
| `ACHIEVEMENT_EARNED` | To client | Achievements | The earner's popup: `{ id, name, description, icon, rewardItem, rewardQuantity, rewardMount, mailed }` |
| `ACHIEVEMENTS_LIST` | To server | Achievements | Ask for your achievements (no data). Sent when the window opens, and after one is earned while it is open |
| `ACHIEVEMENTS` | To client | Achievements | Every achievement that is on, with your progress: `{ achievements: [{ id, name, description, icon, type, count, progress, completedAt, rewardItem, rewardQuantity, rewardMount }] }` |
| `TOGGLE_ACHIEVEMENT_EDITOR` | To client | Achievement editor | Open or close the achievement editor |
| `ACHIEVEMENT_EDITOR_LIST` | To server | Achievement editor | Ask for the achievements, the kinds of deed and the pick lists |
| `ACHIEVEMENT_EDITOR_SAVE` | To server | Achievement editor | Save an achievement (a new one without `id`) |
| `ACHIEVEMENT_EDITOR_DELETE` | To server | Achievement editor | Delete an achievement and every player's progress toward it: `{ id }` |
| `ACHIEVEMENT_EDITOR_DATA` | To client | Achievement editor | The achievements, the kinds of deed, the pick lists, the limits |
| `ACHIEVEMENT_EDITOR_RESULT` | To client | Achievement editor | Whether a save or delete was done |
| `ACHIEVEMENT_EDITOR_UPDATED` | To client | Achievement editor | Another admin changed the achievements |
| `TOGGLE_LOOT_EDITOR` | To client | Loot editor | Open or close the loot table editor |
| `LIST_LOOT_TABLES` | To server | Loot editor | Ask for every loot table |
| `LOOT_TABLE_LIST` | To client | Loot editor | Every loot table |
| `LOOT_EDITOR_CREATE_TABLE` | To server | Loot editor | Create a table |
| `LOOT_EDITOR_DELETE_TABLE` | To server | Loot editor | Delete a table |
| `LOOT_EDITOR_ADD_ITEM` | To server | Loot editor | Add a row to a table |
| `LOOT_EDITOR_REMOVE_ITEM` | To server | Loot editor | Remove a row |
| `LOOT_EDITOR_UPDATE_ITEM` | To server | Loot editor | Change a row |
| `LOOT_EDITOR_SET_GEAR` | To server | Loot editor | Set how many pieces of gear every roll of a table holds: `{ id, gearMin }` |
| `LOOT_EDITOR_RESULT` | To client | Loot editor | Whether the change worked, and the fresh list of tables |
| `PLAYER_EDITOR_OPEN` | To client | Player editor | Open the player editor on one player |
| `PLAYER_EDITOR_LOAD` | To server | Player editor | Ask for a player's snapshot |
| `PLAYER_EDITOR_DATA` | To client | Player editor | The snapshot and the editor's options |
| `PLAYER_EDITOR_SEARCH` | To server | Player editor | Search players or items |
| `PLAYER_EDITOR_RESULTS` | To client | Player editor | Search results |
| `PLAYER_EDITOR_ACTION` | To server | Player editor | Apply one change to the player |
| `PLAYER_EDITOR_RESULT` | To client | Player editor | Whether the change worked, and the fresh snapshot |
| `TOGGLE_CONTROL_PANEL` | To client | Control panel | Open or close the control panel |
| `CONTROL_PANEL_LOAD` | To server | Control panel | Ask for the panel's data |
| `CONTROL_PANEL_DATA` | To client | Control panel | Players, history, activity and what the viewer may do |
| `CONTROL_PANEL_QUERY` | To server | Control panel | Ask for a list, such as permissions or loot tables |
| `CONTROL_PANEL_RESULTS` | To client | Control panel | The list that was asked for |
| `CONTROL_PANEL_ACTION` | To server | Control panel | Run one admin command through the panel |
| `CONTROL_PANEL_RESULT` | To client | Control panel | Whether the command worked, and what it answered |
| `TOGGLE_CREATURE_EDITOR` | To client | Creature editor | Open or close the creature editor |
| `CREATURE_EDITOR_LIST` | To server | Creature editor | Ask for the editor's data |
| `CREATURE_EDITOR_CLOSE` | To server | Creature editor | The editor was closed |
| `CREATURE_EDITOR_DATA` | To client | Creature editor | Templates, abilities, spawns, paths, link groups and pools, and the zones or dungeon name of each map with spawns |
| `CREATURE_EDITOR_RESULT` | To client | Creature editor | Whether a change worked |
| `CREATURE_EDITOR_UPDATED` | To client | Creature editor | Creature data changed |
| `CREATURE_EDITOR_SAVE_TEMPLATE` | To server | Creature editor | Save a creature template |
| `CREATURE_EDITOR_DELETE_TEMPLATE` | To server | Creature editor | Delete a creature template |
| `CREATURE_EDITOR_SAVE_ABILITY` | To server | Creature editor | Save one ability |
| `CREATURE_EDITOR_DELETE_ABILITY` | To server | Creature editor | Delete one ability |
| `CREATURE_EDITOR_SAVE_ABILITIES` | To server | Creature editor | Save a template's abilities together |
| `CREATURE_EDITOR_SAVE_SPAWN` | To server | Creature editor | Save a spawn |
| `CREATURE_EDITOR_DELETE_SPAWN` | To server | Creature editor | Delete a spawn |
| `CREATURE_EDITOR_SAVE_PATH` | To server | Creature editor | Save a patrol path |
| `CREATURE_EDITOR_DELETE_PATH` | To server | Creature editor | Delete a patrol path |
| `CREATURE_EDITOR_SAVE_LINKGROUP` | To server | Creature editor | Save a link group |
| `CREATURE_EDITOR_DELETE_LINKGROUP` | To server | Creature editor | Delete a link group |
| `CREATURE_EDITOR_SAVE_POOL` | To server | Creature editor | Save a spawn pool |
| `CREATURE_EDITOR_DELETE_POOL` | To server | Creature editor | Delete a spawn pool |
| `CREATURE_EDITOR_ACTION` | To server | Creature editor | Run an editor action on live creatures |

### Types the server sends that are not in the registry

The registry is only consulted for incoming packets, so the server can send types it does not list. These are built or sent by the engine today:

| Type | Sent by | Purpose |
|------|---------|---------|
| `AUTH_CONNECT_SUCCESS` | `src/socket/transport.ts` | The WebTransport session was accepted |
| `RECONNECT` | `packetManager.reconnect` | Tells the client to reconnect, for example after its admin role changed |
| `SPELLS` | `packetManager.spells` | The player's spell book, sent at login |
| `STAFF_TOOLS` | `packetManager.staffTools` | `{ tools: string[] }`: the dev tools the player may open, sent at login. The client shows them on the staff bar |
| `EFFECTS` | `packetManager.effects` | The buffs and debuffs active on a player |
| `INVITATION` | `packetManager.invitation` | A friend, party or guild invitation popup. With the action `SUMMON_STONE` it is a summoning stone's offer to come to the stone, answered with `INVITATION_RESPONSE` |
| `UNLOAD_NPCS` | `packetManager.unloadNpcs` | NPCs the client should drop |
| `SPRITE_SHEET_ANIMATION` | `packetManager.spriteSheetAnimation` | A player's sprite layers and animation |
| `BATCH_SPRITE_SHEET_ANIMATION` | `packetManager.batchSpriteSheetAnimation` | The same for several players |
| `SPRITE_SHEET_POSE` | `packetManager.spriteSheetPose` | A player's animation change alone (`{ id, animationState }`) for a client that already holds their sheets. Viewers get it as a datagram with a revision (see Pose datagrams below); this stream form is kept for a connection that takes no datagram and is still read by the client |
| `PARTICLE_LIST` | `packetManager.custom` in the receiver | The list of particles for the editors |
| `TEST_PARTICLE_EVENT` | `packetManager.custom` in the receiver | A particle preview for players nearby |
| `SWITCH` | `packetManager.switchNode` | Cluster mode: connect to another node. `{ nodeId, publicHost, port, wtPort, useSSL, ticket }`, where `ticket` is signed for that node. Sent for a login that belongs on another node, and with `handoff: true` and `resume` when a player crosses a border. See [Cluster Mode](#/engine/cluster/crossing-a-border) |
| `HANDOFF_PREPARE` | `packetManager.handoffPrepare` | Cluster mode: the player walks toward a border. `{ nodeId, publicHost, port, wtPort, useSSL }` of the next node, so the client can open a session there. No ticket |
| `HANDOFF_ABORT` | `packetManager.handoffAbort` | Cluster mode: the handoff will not happen soon. The client closes the session it opened for it. `data` is `null` |
| `HANDOFF_DONE` | `packetManager.handoffDone` | Cluster mode: the new node took the player over and the client keeps its world. `{ map, x, y, direction, walk }`; `walk` is the direction the node walks the player in as it sends the packet (one of the direction names MOVEXY uses), or `null` when it does not walk the player |

## Movement frames

Player positions are the highest-volume traffic, so the server sends them as binary frames with a one-byte header instead of JSON.

| Header | Builder | Layout |
|--------|---------|--------|
| `0x02` | `packetManager.moveXY` | One movement: `u8` header, `u32` player id, `i32` x, `i32` y, `u8` direction and stealth, `u8` padding, `u32` seconds and `u16` milliseconds of the server send time |
| `0x01` | `packetManager.batchMoveXY` | Many movements: `u8` header, `u16` count, then per movement `u32` player id, `i32` x, `i32` y, `u8` direction and stealth |

All numbers are little-endian. The direction byte holds the direction in its low four bits and the stealth flag in bit 4:

| Value | Direction |
|-------|-----------|
| 0 | `up` |
| 1 | `down` |
| 2 | `left` |
| 3 | `right` |
| 4 | `upleft` |
| 5 | `upright` |
| 6 | `downleft` |
| 7 | `downright` |

The client still sends movement as an ordinary `MOVEXY` JSON packet. How the transport batches these frames is described on the [Networking](#/engine/networking) page.

## Pose datagrams

A player's walk, idle or cast change reaches each viewer that already holds the player's sheets as a datagram with its own header, so one native call carries it (`TransportConnection.sendPoseRecords`):

| Header | Builder | Layout |
|--------|---------|--------|
| `0x05` | `src/socket/pose_codec.ts` | Poses: `u8` header, `u16` count, then per pose `u32` player id, `u32` pose revision, `u8` length `n`, and `n` bytes of the animation state in UTF-8 (for example `walk_down`) |

All numbers are little-endian, and a datagram holds whole records within the datagram size the movement datagrams respect. A pose whose id is not a number that fits `u32`, whose revision passed `u32` or whose state does not fit the `u8` length has no record and goes as the `SPRITE_SHEET_POSE` stream packet.

A datagram can be lost, late or out of order, so a pose is state that is repeated, not an event that is queued:

- The pose revision is a counter of one player's pose changes (`poseRev` on the player). It travels with a handed-off player in the handoff state, and the new node counts on from it, so it never sends a lower one.
- After a change the current pose and its revision are sent again to the same viewers a few times shortly after, so a lost datagram is made up for (`POSE_REPEAT_MS` in `src/socket/posedgram.ts`). A newer change of the player stops the repeats of the older one, and repeats due together leave a connection in one datagram.
- The stream copies of a viewer's pose carry the same revision as `poseRev`: the `SPRITE_SHEET_ANIMATION` sent to a viewer that does not hold the player's look yet, and the `SPRITE_SHEET_POSE` sent to a connection without datagrams. It is an added field; an older client ignores it.
- The client applies a pose datagram only if its revision is newer than the one it shows for that player, and only for a player it knows (`applyPoseUpdate` in `core/posepacket.ts`, the same function the stream packet uses). A stream copy whose `poseRev` is older than the one shown is late: its pose is not shown (a sheet still applies its look) and the shown revision stays the higher of the two. The shown revision is forgotten only when the client builds the player anew (spawn, entering the view, a landing). A stream pose or sheet with no `poseRev` (the spawn path, the relay from a neighbouring node, an older engine) is a baseline: it applies and resets the shown revision.

What a client needs to see a player for the first time stays reliable: the full sheets, the pose sent on spawn, on entering the view and at a landing after a handoff, the player's own copy and the relay to neighbouring nodes. With debug logging the `[Pose]` line reports `poseOnly` (stream pose frames), `datagramPose` and `datagramRepeats`, with `streamPoseFramesPerSec` and `datagramPoseSendsPerSec` over the reporting period.

## Adding a packet from a plugin

A plugin uses three [Engine API](#/engine/engine-api) methods: `addPacketTypes` to register the names, `addPacketBuilders` to build what the server sends, and `registerHandlers` to handle what the client sends.

### A packet the server sends

This direction has no restrictions. Register the name, add a builder, and send it.

```ts title="src/plugins/arena/src/index.ts"
import packet from "@engine/modules/packet";
import { packetManager } from "@engine/socket/packet_manager";
import { listener, Events } from "@engine/systems/events";

const plugin: GamePlugin = {
  register(engine) {
    engine.addPacketTypes(["ARENA_STATE"]);

    engine.addPacketBuilders({
      arenaState: (data: { round: number; alive: number }) => [
        packet.encode(JSON.stringify({ type: "ARENA_STATE", data })),
      ],
    });

    listener.on(Events.MAP_ENTER, ({ player, mapName }) => {
      if (mapName !== "arena" || !player?.wt) return;
      for (const frame of (packetManager as any).arenaState({ round: 1, alive: 8 })) {
        player.wt.send(frame);
      }
    });
  },
};

export default plugin;
```

The client then needs code that handles `ARENA_STATE`. The browser client lives in the gateway repository, see the [Gateway overview](#/gateway/overview).

### A packet the client sends

The intended flow is to register the type and a handler:

```ts title="Handling a client packet"
engine.addPacketTypes(["ARENA_JOIN"]);

engine.registerHandlers({
  ARENA_JOIN: async (wt, currentPlayer, data, sendPacket) => {
    if (!currentPlayer || currentPlayer.isGuest) return;
    const arenaId = Number(data?.arenaId);
    if (!Number.isInteger(arenaId)) return;
    sendPacket(wt, packetManager.notify({ message: `Joined arena ${arenaId}` }));
  },
});
```

:::danger New incoming types are closed by the validity check
The receiver builds its set of valid types once, when `receiver.ts` is first imported:

`const validPacketTypes = new Set<string>(Object.values(packetTypes) as string[]);`

That happens before any plugin loads. `addPacketTypes` adds the name to the `packetTypes` object but not to this set. As the code stands, a packet with a plugin-defined type never reaches the interceptors or your handler: the check closes the sender's connection with `wt.close(1007, "Invalid packet type")` and returns.

Until the set is kept in step with the registry, do not send new type names from the client. Two approaches work today:

- Register a handler for a type that is already in the registry and not handled by the engine, and tell your messages apart by a field in `data`.
- Use an HTTP route added with `addHttpRoute` for requests that do not need the game connection.
:::

A handler registered for a built-in type replaces the engine's handling of that type completely. To watch a built-in packet without replacing it, use [`onPacket`](#/engine/engine-api/onpacket) and return `false`.

### Rules for plugin packets

- Prefix type names and builder names with your plugin's name so they cannot collide with the engine's or another plugin's.
- Validate everything in `data`. It comes straight from the client.
- Check `currentPlayer` for `null`. Handlers run for connections that have not logged in.
- Use `sendPacket` or `wt.send` for anything that must arrive, and `wt.sendBestEffort` only for updates that repeat.

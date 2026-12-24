---
title: Integration
description: How the engine, the browser client and the editors talk to the asset server: the auth key, every HTTP endpoint, the sync on startup and editor saves.
order: 50
---

The asset server has one interface: HTTP. This page lists every endpoint with its method, parameters and purpose, explains which calls need the auth key, and walks through the two flows that matter most: the engine's sync on startup and a save from the map editor.

## Who calls the asset server

| Caller | What it does | Authenticated |
| --- | --- | --- |
| Browser client | Downloads tilesets, map chunks, map images, sprites, icons, sprite sheets and audio with `GET` requests. | No |
| Game engine | Syncs maps and worlds at startup, forwards editor saves, and fetches asset lists for the editors. | Yes, for sync and saves |
| Editors | The in-game editors run in the browser. They read images directly and save through the engine. | Through the engine |

The browser finds the asset server in two ways. The gateway builds its own `ASSET_SERVER_URL` into the client when it starts, and the engine sends its `ASSET_SERVER_URL` along with every map. Both must be an address the player's browser can reach.

## Addresses and the auth key

```env title="Engine environment"
# Sent to browsers, and used for the engine's own calls unless the next line is set
ASSET_SERVER_URL=https://assets.example.com:8443

# Optional: a private address for the engine's own calls
ASSET_SERVER_INTERNAL_URL=https://127.0.0.1:8083

# Must equal ASSET_SERVER_AUTH_KEY on the asset server
ASSET_SERVER_AUTH_KEY=change-me
```

The key is a shared secret. It is sent as the `authKey` field of the JSON body, not as a header:

```bash title="An authenticated request"
curl -X POST http://localhost:8000/world-list \
  -H "Content-Type: application/json" \
  -d '{"authKey":"change-me","serverId":"server-1"}'
```

A wrong or missing key is answered with:

```json title="401"
{ "error": "Invalid authentication key" }
```

- On the asset server the key is `ASSET_SERVER_AUTH_KEY`, with `GATEWAY_AUTH_KEY` as a fallback. The engine applies the same fallback when it sends the key.
- Every `POST` endpoint needs the key. No `GET` endpoint does: everything a `GET` returns is public.
- The key never reaches the browser. Editor saves travel from the browser to the engine over the game connection, and the engine adds the key.

:::danger Use HTTPS or a private address for authenticated calls
The key travels in the request body. Over plain HTTP on a public network it can be read in transit. Use TLS on the asset server, or point `ASSET_SERVER_INTERNAL_URL` at a loopback or private address.
:::

## Endpoints

### Public endpoints

| Method | Path | Parameters | Purpose |
| --- | --- | --- | --- |
| GET | `/status` | None | Health check. Returns `{"status":"OK"}`. |
| GET | `/asset-version` | None | One hash over the sprites, icons and sprite sheets read at startup: `{ "version" }`. The gateway's service worker drops the copies it keeps when it changes. See [How responses are cached](#/assets/overview/the-games-service-worker). |
| GET | `/tileset` | `name`: file name with extension | One tileset file as JSON: `{ "name", "data" }`, where `data` is the file gzipped and base64 encoded. Revalidated with an `ETag`. |
| GET | `/map-chunk` | `map`, `x`, `y`, `size` (default 25) | One chunk of a map or world as JSON. Gzipped when the client accepts it. |
| GET | `/worldmap` | `name`, optional `rx` and `ry`, or `sharp` | The baked map image as PNG. With `rx` and `ry`, one full detail region of a world. With `sharp=1`, a map that is no world drawn from its tiles' own art. On one with an object layer named `Dungeon Portals`, only the ground that can be reached from a portal and the cliffs along it are drawn, and the rest is transparent. A dungeon in solid rock is drawn whole. |
| GET | `/worldmap-picture` | `name` | The picture uploaded for a map in the [World Map Editor](#/tools/world-map-editor), with an `ETag`. 404 when it has none. |
| GET | `/sprite` | `name`: with or without `.png` | A sprite as PNG. Falls back to the `missing_icon` image. Revalidated with an `ETag`, as are `/icon`, `/sprite-sheet-image` and `/sprite-sheet-template`. |
| GET | `/sprites` | None | Names of all sprites: `{ "sprites": [{ "name" }] }`. |
| GET | `/icon` | `name`: with or without `.png` | An icon as PNG. Falls back to the `missing_icon` image. |
| GET | `/icons` | None | Names of all icons: `{ "icons": [{ "name" }] }`. |
| GET | `/sprite-sheet-image` | `name` | The PNG of a sprite sheet. |
| GET | `/sprite-sheet-template` | `name` | The animation template JSON of a sprite sheet. |
| GET | `/sprite-sheets` | None | All sprite sheets: `{ "spriteSheets": [{ "name", "slot", "icon", "hasTemplate", "hasImage" }] }`. |
| GET, HEAD | `/audio` | `name`: with or without extension | An audio file. Supports `Range` requests and `ETag`. |
| GET | `/audios` | None | All audio files: `{ "audio": [{ "name", "mime" }] }`. |
| GET | `/tile-sounds` | None | The footstep sounds set on tiles in the map editor: `{ "tilesets": { "<tileset>": { "<tile id>": "<sound>" } } }`. |
| GET | `/tileset-list` | None | Names of the tileset images: `{ "tilesets": ["environment.png"] }`. Used by the map editor's New map form. |

### Authenticated endpoints

All of these take a JSON body that includes `authKey`.

| Method | Path | Body fields | Purpose |
| --- | --- | --- | --- |
| POST | `/map-checksums` | `checksums`, `serverId` | Map sync. Returns every map whose checksum differs from the one sent. |
| POST | `/map-changes` | `epoch`, `since`, `serverId` | Returns the maps changed since the place given. |
| POST | `/map-events` | `epoch`, `since`, `serverId` | Stream: the maps changed since the place given, then each change as it is made. Followed by the engine while it runs. |
| POST | `/world-list` | `serverId` | Lists the worlds with the hashes of their sync files. |
| POST | `/world-file` | `id`, `file` | Returns one sync file of a world as binary. |
| POST | `/save-map-chunks` | `mapName`, `chunks`, optional `bounds`, `serverId` | Saves edited chunks of a map or world to disk. |
| POST | `/save-map-properties` | `mapName`, optional `graveyards`, `warps`, `zones` | Saves the graveyards, warps and zones of a map or world to disk. |
| POST | `/update-map` | `mapName`, `mapData`, `serverId` | Replaces a whole map in the cache. Not written to disk. Refused for worlds. |
| POST | `/create-map` | `name`, `kind` (`map` or `world`), `width`, `height`, `infinite`, `tilesets` | Writes a new, blank map or world into the maps folder. Sent by the map editor's New map form. |
| POST | `/save-tile-sounds` | `changes`: `[{ "tileset", "ids", "sound" }]` | Saves footstep sounds of tiles to `tilesounds.json` in the assets folder. |
| POST | `/worldmap-pictures` | None | Lists every uploaded world map picture: `{ map, type, width, height, version }`. |
| POST | `/save-worldmap-picture` | `map`, `data` (base64, or null to delete) | Keeps the picture of a map as `worldmaps/<map>.png`, `.jpg` or `.webp` in the assets folder, or deletes it. |

### General behaviour

- `OPTIONS` requests are answered with `204` and permissive CORS headers. Responses carry `Access-Control-Allow-Origin: *`.
- `HEAD` is answered by the `GET` handler of the same path.
- `CONNECT`, `TRACE` and `TRACK` are answered with `403`.
- Names passed in `name` cannot contain `/`, `\` or `..`. Such a request is rejected.
- There is no static file serving. A file that is in the assets folder but not reachable through an endpoint above cannot be downloaded.

## Sync on startup

The engine keeps its own copy of every map so that it can run collision, warps and spawns without asking the asset server during play. It refreshes that copy each time it starts, before it loads any map, and checks it again while it runs.

### Map sync

```json title="POST /map-checksums, request"
{
  "authKey": "change-me",
  "serverId": "server-1",
  "checksums": {
    "overworld.json": "<sha256>",
    "inside.json": "<sha256>"
  }
}
```

```json title="Response"
{
  "success": true,
  "outdatedMaps": [
    { "name": "overworld.json", "checksum": "<sha256>", "data": { "width": 100, "height": 100, "layers": [] } }
  ],
  "maps": ["inside.json", "overworld.json"],
  "changes": { "epoch": "<uuid>", "seq": 12 }
}
```

- The asset server compares each of its maps with the checksum the engine sent. A map the engine does not have, or has in a different version, is returned in full.
- The engine writes each returned map into its `src/assets/maps` folder, then loads its maps from there.
- `maps` names every map the asset server has. Before it loads its maps, the engine removes a local map that is not in this list.
- `changes` is the engine's place in the asset server's list of changed maps, described below.
- The response can be several megabytes and is gzipped.
- An engine that sends an empty `checksums` object receives every map.

The sync runs before the maps are loaded, and once more after the engine has registered with the gateway. The run after registering retries with a growing delay if the asset server does not answer.

### Changed maps while running

The asset server keeps a list of changed maps (`modules/mapchanges.ts`): each save through `/update-map`, `/save-map-chunks` or `/save-map-properties`, each map made with `/create-map`, and, at startup, each map that is new or differs from the last run. Every change has a number, and a map changed twice is listed once, with the number of its last change. `epoch` names the list.

The list keeps its `epoch` and numbers across restarts. The asset server saves them, with the checksum of every map, in `.map-sync-state` in the maps folder (or in the file `MAP_SYNC_STATE_FILE` names) after each change. At startup it compares the maps on disk with that file and lists only the maps that differ. An asset server restarted after an upload so sends the engines only the uploaded maps. Without the file (a first start), it starts a new list with a new `epoch`.

The engine follows the list over one open connection, `POST /map-events` (`followAssetServerMapChanges` in `assetloader.ts`). The request is the same as for `/map-changes` below. The response is a stream with one JSON object per line:

- The first line is the `/map-changes` answer for the place the engine sent.
- Each later line is a change, as it is made: `{ "epoch", "from", "seq", "maps": [...] }` for a map, or `{ "worlds": true }` when a world was saved or made. The engine then runs the [world check](#/engine/world-maps/changes-made-outside-the-game).
- An empty line is sent every 5 seconds to keep the connection open.

The engine takes a map change only when its `from` is the engine's place. A change it already has is skipped. A gap, or another `epoch`, makes it connect again with its place, and the first line then fills the gap. When the connection ends or no line arrives for 20 seconds, the engine connects again: after 1 second, then with a delay that doubles up to 30 seconds while the asset server cannot be reached. At each connect it also runs the world check, so changes made while it was away arrive.

The asset server answers `503` until it has read its maps. An asset server without `/map-events` answers `404`: the engine then asks `/map-changes` every `WORLD_SYNC_INTERVAL` seconds instead. `WORLD_SYNC_INTERVAL=0` turns both off.

```json title="POST /map-changes, request"
{
  "authKey": "change-me",
  "serverId": "server-1",
  "epoch": "<uuid>",
  "since": 12
}
```

```json title="Response"
{
  "success": true,
  "epoch": "<uuid>",
  "seq": 13,
  "full": false,
  "maps": [
    { "name": "overworld.json", "checksum": "<sha256>", "data": { "width": 100, "height": 100, "layers": [] } }
  ]
}
```

- `seq` is the engine's new place.
- `full` is `true` when the `epoch` sent is not the list's, or the place is older than the changes the list still holds (it keeps the last 256 maps changed). The engine then runs the map sync above once, and its answer gives the engine its new place.

When a map comes back from either call after startup, the engine takes it in at once (`takeInMaps` in `assetloader.ts`). A map whose file on the engine already has the same checksum is skipped, so the engine's own save is not read twice. A map with a map editor save under way is skipped too, on the saving engine and, in cluster mode, on every node the saving node told of it (`map-saving` peer news): the asset server sends the save as soon as it has written it, before the save has finished, and the save takes in the asset server's copy itself (`modules/mapsaves.ts`). When that save ends without saving, the engine compares every map with the asset server's again and takes in the ones that differ. For every other map:

1. It writes the map to `src/assets/maps` and reads it again: collision, warps, graveyards, shadow layers and the chunk data it sends to clients.
2. It removes the map's particle and placed NPCs and makes new ones from the new objects layer.
3. It clears the map's cached chunks, the chunks read for its marked tiles, and movement data.
4. A map the engine did not have is added as a new map, and other servers in a cluster are told about it.
5. Every player on the map on this server loads it again where they stand. The map has a new version, so their clients drop the chunks they kept and fetch the new ones, and they are sent the NPCs, particles, creatures and weather around them again.

The engine remembers the checksum of each map it took in, so a map is not read again until the asset server's copy changes once more.

```text title="Game server log"
Map overworld.json changed on the asset server: read again
```

:::warning Start the asset server first
If the first sync fails, the engine logs a warning and loads whatever maps it already has. On a fresh install it has none, and it cannot start without at least one map.
:::

### World sync

Worlds are too large for `/map-checksums`, so they have their own two calls.

```json title="POST /world-list, response"
{
  "success": true,
  "worlds": [
    {
      "id": "continent",
      "name": "continent.json",
      "files": {
        "manifest.json": "<sha256>",
        "collision.bits": "<sha256>",
        "nopvp.bits": "<sha256>"
      }
    }
  ]
}
```

For every file whose hash differs from the engine's local copy:

```json title="POST /world-file, request"
{ "authKey": "change-me", "id": "continent", "file": "collision.bits" }
```

The answer is the raw file with the content type `application/octet-stream`, gzipped when the client accepts it. Only `manifest.json`, `collision.bits` and `nopvp.bits` can be requested. Any other file name is answered with `400 Unknown world file`, and the pack files are never sent.

The engine removes a local world that the asset server no longer lists, and it skips the world sync when the asset server cannot be reached. The format of these files is described in [World maps](#/assets/world-maps).

## What the browser downloads

Once a player is in the game, the client loads what it needs directly from the asset server:

| Moment | Requests |
| --- | --- |
| Entering a map | `/tileset?name=...` for each tileset image of the map. |
| Moving around | `/map-chunk?map=...&x=...&y=...&size=...` for the chunks near the player. |
| Opening the full map | `/worldmap?name=...`, and `/worldmap?name=...&rx=...&ry=...` when zooming into a world. |
| Drawing characters | `/sprite-sheet-template?name=...` and `/sprite-sheet-image?name=...` for bodies, heads, armor and mounts. |
| Drawing items and spells | `/icon?name=...` and `/sprite?name=...`. |
| Music and sound | `/audio?name=...`. |

The engine builds many of these URLs itself from its `ASSET_SERVER_URL` and sends them to the client with the data they belong to, for example the icon of an item or the sprite sheets of a player.

## Editor saves

### The map editor

A save in the [map editor](#/tools/map-editor) takes this path:

```text title="Map editor save"
Browser (map editor)
   |  SAVE_MAP packet over the game connection
   v
Game engine
   |  checks the player's permission: server.admin or server.*
   |  POST /save-map-chunks        (edited chunks)
   |  POST /save-map-properties    (graveyards, warps and zones, when present)
   v
Asset server
   |  updates its cache, writes the map file or the world's packs
   v
Game engine
      applies the new collision data, updates warps and graveyards
```

```json title="POST /save-map-chunks, request"
{
  "authKey": "change-me",
  "serverId": "server-1",
  "mapName": "overworld",
  "chunks": [
    {
      "chunkX": 3,
      "chunkY": 5,
      "width": 32,
      "height": 32,
      "layers": [
        { "name": "Ground", "data": [1, 1, 2] }
      ]
    }
  ],
  "bounds": null
}
```

`data` holds `width * height` tile ids (shortened above). `mapName` may be given with or without `.json`. `bounds` is only used for infinite maps: it tells the server how far the editor grew the map.

```json title="Response"
{
  "success": true,
  "checksum": "<sha256>",
  "message": "Saved 1 chunk(s) for map overworld"
}
```

| Status | Meaning |
| --- | --- |
| 200 | Saved. The new checksum is returned. For a world, `changed` lists the chunks that differ from what was on disk. |
| 400 | `mapName` or `chunks` is missing, or a world rejected the chunks (outside the world, wrong chunk size, invalid tile). |
| 401 | Wrong auth key. |
| 404 | No map with that name. |
| 500 | The save failed. |

```json title="POST /save-map-properties, request"
{
  "authKey": "change-me",
  "mapName": "overworld",
  "graveyards": [
    { "name": "Town", "position": { "x": 320, "y": 480 } }
  ],
  "warps": [
    {
      "name": "Cave entrance",
      "map": "cave",
      "x": 64,
      "y": 96,
      "position": { "x": 1200, "y": 800 },
      "size": { "width": 32, "height": 32 }
    }
  ],
  "zones": [
    {
      "name": "Riverside",
      "text": "Welcome to Riverside",
      "music": "riverside theme",
      "outline": [[[40, 40], [60, 40], [60, 58], [40, 58]]]
    }
  ]
}
```

A zone's `outline` is in tiles; the asset server checks every zone against the map's size and works out its `bbox` (see [Zones](#/engine/zones)). One bad zone rejects the save with `400`.

For a warp, `position` and `size` describe the warp area on this map, and `map`, `x`, `y` are the destination. A list that is left out is not changed.

What is written, and what happens when the disk write fails, is described in [Overview](#/assets/overview/map-data-persistence). For worlds see [World maps](#/assets/world-maps/saving-edits).

### The other editors

The [spell](#/tools/spell-editor), [item](#/tools/item-editor), [NPC](#/tools/npc-editor), [creature](#/tools/creature-editor), [quest](#/tools/quest-editor), [particle](#/tools/particle-editor) and [player](#/tools/player-editor) editors save their data to the engine's database, not to the asset server. They only read from the asset server, to let you pick images:

| Endpoint | Used for |
| --- | --- |
| `/icons` | The list of icons to choose from. |
| `/sprites` | The list of sprites, for example for spells and particles. |
| `/sprite-sheets` | The list of sprite sheets, each with its slot and matching icon. |
| `/icon`, `/sprite`, `/sprite-sheet-image` | The preview images themselves. |

Some lists are fetched by the engine and handed to the editor, others are fetched by the browser directly. Either way the editors show what the asset server loaded at its last start. Add a new image to the assets folder, restart the asset server, and it appears in the pickers.

## Testing the connection

```bash title="Is the server up?"
curl http://localhost:8000/status
```

```bash title="Is the auth key right?"
curl -X POST http://localhost:8000/map-checksums \
  -H "Content-Type: application/json" \
  -d '{"authKey":"change-me","serverId":"test","checksums":{}}' \
  --compressed -o maps.json -w "%{http_code}\n"
```

A `200` with a `maps.json` file means the key is accepted. A `401` means it is not.

On the asset server, a sync that sends maps to the engine is logged like this:

```text title="Asset server log"
[AssetServer] Map sync for server-1: 1 outdated maps
```

A sync that finds every map up to date, and every `/world-list` request, is logged at debug level only; a `/map-changes` or `/map-events` request is logged only when it returns maps.

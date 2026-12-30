---
title: Database
description: MySQL and SQLite, the setup scripts, the query function and its worker pool, transactions, the rule that reads come from caches, and the main tables.
order: 60
---

The engine stores accounts, characters and game data in a SQL database and reaches it through one function, `query`, that runs on a pool of worker threads. This page covers the supported engines, how the schema is created, how to run queries, and the rule that keeps the database out of the hot path.

## MySQL and SQLite

`DATABASE_ENGINE` selects the engine. MySQL is the one meant for real servers. SQLite needs no database server and is handy for local development.

:::tabs
```env title="MySQL"
DATABASE_ENGINE=mysql
DATABASE_HOST=localhost
DATABASE_PORT=3306
DATABASE_NAME=frostfire_forge
DATABASE_USER=root
DATABASE_PASSWORD=change-me
SQL_SSL_MODE=DISABLED
```
```env title="SQLite"
DATABASE_ENGINE=sqlite
DATABASE_NAME=frostfire_forge
# Or name the file in full (DATABASE_NAME is then not needed):
# DATABASE_PATH=./data/frostfire_forge.sqlite
```
:::

| | MySQL | SQLite |
|---|-------|--------|
| Setup script | `bun setup` (uses `.env.production`) | `bun setup-localdb` (uses `.env.development`), or `bun setup` (uses `.env.production`) |
| Where the data lives | Your MySQL server | `DATABASE_PATH` when set, otherwise `<system temp dir>/frostfire_forge/<DATABASE_NAME>.sqlite` |
| Connection | TLS optional (`SQL_SSL_MODE`) | A local file, opened in WAL mode with foreign keys on |
| Text comparison in `WHERE` | Case insensitive | Case sensitive |

:::warning SQLite data sits in the temp directory
Without `DATABASE_PATH`, the SQLite file is created under the operating system's temporary directory (`os.tmpdir()`). Cleaning that directory deletes your local database. For data you want to keep, set `DATABASE_PATH` to a file outside it.
:::

:::note
The query worker also contains a `postgres` branch, but there is no PostgreSQL setup script and parts of the engine write MySQL specific SQL. Treat it as unsupported.
:::

### Statements are written for MySQL

The systems write MySQL's SQL. SQLite does not read two of its forms, so `sqlWrapper` (`src/controllers/sqlescape.ts`) rewrites them when the engine is SQLite. Single queries and transactions both pass through it.

| Written in a system | Sent to SQLite |
|---------------------|----------------|
| `INSERT IGNORE INTO ...` | `INSERT OR IGNORE INTO ...` |
| `... ON DUPLICATE KEY UPDATE a = ?` | `... ON CONFLICT DO UPDATE SET a = ?` |
| `VALUES(a)` inside that update | `excluded.a` |

Only the statement's own words are rewritten. A value that happens to contain them, or a quoted part of the statement, is left as it is. Nothing else is translated: a statement that uses another MySQL-only function or type will fail on SQLite, so write new statements with SQL both engines read.

:::note Rows changed by an upsert
MySQL counts an upsert as 1 row when it inserts, 2 when it updates, and 0 when the row already held the same values. SQLite counts 1 for both. Do not put `mustChange` (see Transactions below) on an upsert that may write the same values back.
:::

Several systems compare names the way the database would, so that a cached list and a `WHERE name = ?` agree:

```ts title="src/systems/weather.ts"
// The weathers a WHERE on a name picks: MySQL compares text without regard to case, the other engines exactly.
const sameName = (a: string, b: string) =>
  (process.env.DATABASE_ENGINE || "mysql") === "mysql" ? String(a).toLowerCase() === String(b).toLowerCase() : a === b;
```

## Setup scripts

The scripts create every table with `CREATE TABLE IF NOT EXISTS` and insert seed rows only when they are missing, so they can be run again safely.

:::tabs
```bash title="MySQL (production)"
# Writes the config files if missing, then creates the schema
bun setup-production

# Or only the schema, using .env.production
bun setup
```
```bash title="SQLite (local)"
# Set DATABASE_ENGINE=sqlite in .env.development first
bun setup-localdb
```
:::

| Script | File | Environment file |
|--------|------|------------------|
| `bun setup` | `src/utility/database_setup_dispatch.ts`: runs `database_setup_sqlite.ts` when `DATABASE_ENGINE=sqlite`, otherwise `database_setup.ts` | `.env.production` |
| `bun setup-production` | `create-config --environment production`, then `bun setup` | `.env.production` |
| `bun setup-localdb` | `src/utility/database_setup_sqlite.ts` | `.env.development` |

The MySQL script first runs `CREATE DATABASE IF NOT EXISTS` and `USE` for `DATABASE_NAME`. To run it against your development database, call it with the other environment file:

```bash title="MySQL schema for development"
bun --env-file=.env.development ./src/utility/database_setup.ts
```

Besides the tables, the scripts seed:

- The permission types (`admin.*`, `server.*`, `tools.*` and so on). See [Permissions](#/engine/permissions).
- Default spells, a default mount, the home item `Home Stone` and demo quests.
- The weathers `clear`, `thunderstorm`, `darkness`, `rainy`, `snowy`, `sandstorm`, `tornado`, `blizzard`, `fog`, `partial_cloudy` and `cloudy`.
- The world `overworld` with the weather `rainy` (the SQLite script also adds a world named `default`).
- Indexes.

:::note No accounts are seeded
The scripts create no accounts. Make the first admin with the gateway's `bun create-admin <username> <email>`. See [Quick start](#/getting-started/quick-start).
:::

:::note The gateway shares this database
Accounts are created by the gateway, and the gateway's own setup adds columns the engine reads (for example `twofa_pending` on `accounts`). Run the gateway's setup as well. See the gateway's [Configuration](#/gateway/configuration) page.
:::

## The query function

All database access goes through the default export of `src/controllers/sqldatabase.ts`. Never open a connection yourself.

```ts title="src/controllers/sqldatabase.ts"
export default async function query<T>(sql: string, values?: any[]): Promise<T[]>
```

```ts title="Running queries"
import query from "@engine/controllers/sqldatabase";

// SELECT returns an array of rows
const rows = await query<{ copper: number; silver: number; gold: number }>(
  "SELECT copper, silver, gold FROM currency WHERE username = ?",
  [username]
);
const balance = rows[0] ?? null;

// An array value expands to a list, for IN (...)
const sessions = await query(
  "SELECT id, session_id FROM accounts WHERE id IN (?)",
  [[1, 2, 3]]
);

// INSERT, UPDATE and DELETE take values the same way
await query("INSERT INTO whitelist (realm, username) VALUES (?, ?)", [realm, username]);
```

### Placeholders

Each `?` is replaced by one value, escaped for the configured engine, before the statement is sent (`src/controllers/sqlescape.ts`).

| JavaScript value | Written as |
|------------------|-----------|
| `null`, `undefined` | `NULL` |
| string | A quoted string, quotes doubled. On MySQL backslashes are escaped too. |
| number | The number |
| boolean | `1` or `0` |
| `Date` | `'YYYY-MM-DD HH:MM:SS'` (UTC) |
| array | Its values, comma separated. An empty array throws. |
| anything else | `String(value)`, quoted |

The number of `?` must equal the number of values, or the call throws `Number of placeholders does not match number of parameters`.

:::warning Only values are escaped
Table and column names are not placeholders. Never build them from user input. Always pass user supplied data as values.
:::

### The worker pool

`query` does not talk to the database on the main thread. It posts the statement to a worker and resolves when the worker answers.

```ts title="src/controllers/sqldatabase.ts"
export default async function query<T>(sql: string, values?: any[]): Promise<T[]> {
  return ask<T[]>({ sql, values: values || [] });
}

function ask<T>(work: { sql: string; values: any[] } | { transaction: TransactionStatement[] }): Promise<T> {
  return new Promise((resolve, reject) => {
    const queryId = `query_${++queryIdCounter}_${Date.now()}`;
    const worker = getNextWorker();
    // ... a timeout is armed, then:
    worker.postMessage({ id: queryId, ...work });
  });
}
```

| Property | Value |
|----------|-------|
| Pool size | `DB_WORKER_POOL_SIZE`, default 8 |
| Worker choice | Round robin |
| Connections | Each worker opens its own (MySQL: a small pool per worker) |
| Startup | The module waits for every worker to connect. A worker keeps retrying for a while, and the pool gives up after a longer one. |
| Timeout in the worker | Each attempt of a statement has its own timeout |
| Retries in the worker | A statement is tried again a few times, a short pause apart, only after connection errors and timeouts |
| Timeout on the main thread | Longer than the worker's, so the worker times out first; the promise then rejects with a `Query timeout` error |

Because statements are spread over workers, two statements sent one after the other without `await` may reach the database in either order. When order matters, `await` the first, or run both through a `turns()` queue (see [Caching](#/engine/caching/one-change-at-a-time-turns)).

:::warning A timed out write may still have happened
A rejected `query` does not prove the statement was not applied. Code that keeps a cached copy drops that copy when a write throws, so the next read loads the truth. Follow the same pattern.
:::

`drainQueries()` (a named export of the same module) resolves once every statement sent so far has been answered or has timed out.

## Transactions

Statements sent with `query` are separate: each may land on another worker and another connection. When several writes must all be kept or all be undone, send them together with `transaction`, a named export of the same module.

```ts title="src/controllers/sqldatabase.ts"
export async function transaction(statements: TransactionStatement[]): Promise<any[]>

interface TransactionStatement {
  sql: string;
  values?: any[];
  mustChange?: boolean;
}
```

```ts title="All or nothing"
import { transaction, GuardError } from "@engine/controllers/sqldatabase";

try {
  await transaction([
    {
      sql: "UPDATE my_plugin_scores SET points = points - ? WHERE username = ? AND points >= ?",
      values: [cost, username, cost],
      mustChange: true,
    },
    { sql: "INSERT INTO my_plugin_unlocks (username, unlock) VALUES (?, ?)", values: [username, unlock] },
  ]);
} catch (error) {
  if (error instanceof GuardError) {
    // Statement number error.statement changed no rows: not enough points. Nothing was written.
  }
}
```

| Behaviour | Detail |
|-----------|--------|
| Where it runs | The whole list goes to one worker and runs on one connection, in order |
| Result | One result per statement, as `query` would give it |
| A statement fails | Everything is undone and the call throws the database's error |
| `mustChange: true` | Everything is undone and the call throws a `GuardError` when that statement changes no rows |
| Timeout | One timeout covers the whole list; when it passes, the list is undone |
| Retries | Only when the transaction never opened. One that opened is never sent a second time. |

:::warning mustChange counts rows that changed
MySQL does not count a row that already held the values written. Use `mustChange` on statements that change what they find (`points = points - ?`), not on ones that may write the same value back.
:::

A `mustChange` statement puts a check and a write in one step that no other write can come between. That is what keeps coins from being spent twice and an item from being given away twice.

### Changes that span systems

The inventory, the currency, the stats and the quest log each hold their own cached rows and queue their own writes. A change made of several of them (a quest hand-in gives items, experience and coins and completes the quest) goes through a batch from `src/services/batch.ts`:

```ts title="One change, several systems"
import { atomically } from "@engine/services/batch";
import currency from "@engine/systems/currency";
import inventory from "@engine/systems/inventory";

await atomically([buyer], async (batch) => {
  await currency.remove(buyer, price, batch);
  await inventory.add(buyer, { name: "Health Potion", quantity: 1 }, batch);
});
```

A system call that is handed the batch adds its statement to it instead of sending it. When the function returns, the batch sends everything as one `transaction`. Only then does each system update the rows it holds. If the transaction is not kept, each system drops the rows it holds for those players and the call throws.

| Rule | Why |
|------|-----|
| Name every player whose rows change | A batch waits for any other batch of the same players, so two of them never work from the same rows |
| Hand the batch to every system call inside it | A call without it would wait for a turn the batch holds until it ends |
| Do not start a batch inside another for the same player | The inner one would wait for the outer one |
| Throw inside the function to cancel | Nothing is sent and no cached row changes |
| Read what you need before or inside the function | Reads see the rows as they were until the transaction is kept |

These calls accept a batch today:

| Call | Notes |
|------|-------|
| `inventory.add(name, item, batch)` | Resolves to `true` when a statement was added |
| `inventory.remove(name, item, batch)` | Resolves to `undefined` when the player holds none of the item |
| `currency.add(username, amount, batch)` | Resolves to the balance after |
| `currency.remove(username, amount, batch)` | Resolves to the balance after |
| `player.increaseXp(username, xp, batch)` | Resolves to the experience and level after |
| `writeQuestRowsIn(batch, username, write)` | From `src/systems/quests/log.ts`, for quest log rows |
| `collectables.add(collectable, batch)` | Resolves to `true` when a statement was added, `false` when the player has it already |
| `mail.deliverIn(batch, recipient, letter)` | A mail from the game itself, such as a reward that did not fit in the bags |
| `tradeLog.write(batch, trade)` | From `src/systems/tradelog.ts`. Returns the record, which has its id once the batch is kept. |
| `grant(username, quest, rewardChoiceIndex, batch)` | From `src/systems/quests/rewards.ts`, for a quest's rewards |

Quest hand-ins, corpse loot, chest loot and saving inventory slots use this, so each of them is kept whole or not at all.

## Reads come from caches

This is the most important rule for engine and plugin code:

:::danger The rule
Requests from clients never read the database. They read from a cache. A change writes the database first, then updates the cache.
:::

The caches are described on the [Caching](#/engine/caching) page. In short:

- Static game data (items, spells, NPCs, maps) is in `assetCache`, loaded at startup.
- Online players are in `playerCache`.
- Rows that belong to a player or to a small table are held by `rowCache` and `tableCache` from `src/services/datacache.ts`.

A system therefore has exactly one place that selects, the `load` function of its cache:

```ts title="src/systems/currency.ts"
const rows = rowCache<Currency>("currency", async (username) => {
  const response = await query("SELECT copper, silver, gold FROM currency WHERE username = ?", [username]) as Currency[];
  return response[0] ?? null;
}, { perPlayer: true });

const currency = {
  async get(username: string): Promise<Currency> {
    if (!username) return { copper: 0, silver: 0, gold: 0 };
    return (await rows.get(username)) ?? { copper: 0, silver: 0, gold: 0 };
  },
  // ...
};
```

And every write goes database first, cache second:

```ts title="Write order"
await query("UPDATE worlds SET name = ?, weather = ? WHERE name = ?", [name, weather, name]); // 1. database
await assetCache.set("worlds", updatedList);                                                  // 2. cache
```

Where the database is still read directly:

| Where | Why |
|-------|-----|
| A cache's `load` function | To fill the cache |
| The login worker threads | Caches are off there, a login reads fresh rows |
| Startup (`assetloader.ts`, `loadTables()`) | To fill the caches |
| The regular session check and save | Server side housekeeping, not a client request |

## Main tables

Created by `src/utility/database_setup.ts`. Column lists are shortened to the ones you are most likely to need.

### Accounts and characters

| Table | Holds | Key columns |
|-------|-------|-------------|
| `accounts` | One row per account and character | `id`, `username`, `email`, `password_hash`, `role`, `banned`, `map`, `position`, `direction`, `session_id`, `party_id`, `guild_id`, `guest_mode`, `is_dead`, `class_id` (the character's class, `NULL` while it has none; added at server start when missing) |
| `stats` | Health, mana, level and stat bonuses | `username`, `health`, `max_health`, `mana`, `max_mana`, `xp`, `max_xp`, `level` |
| `clientconfig` | Each character's hotbar and inventory order | `username`, `hotbar_config`, `inventory_config`. Its volume, frame rate and other settings columns are only read until the account has settings of its own (`accounts.client_settings`, JSON, shared by all its characters; added at server start when missing) |
| `permissions` | Permissions of a user, comma separated | `username`, `permissions` |
| `permission_types` | Every permission name that exists | `name` |
| `whitelist` | Usernames allowed on a realm | `realm`, `username` |

### Items and belongings

| Table | Holds | Key columns |
|-------|-------|-------------|
| `items` | Item definitions. `sell_price` is what a vendor pays for one, in copper (1 unless set, 0 for an item vendors do not buy). A consumable gives back `restore_health` and `restore_mana` when used, and `no_combat` (0 or 1) keeps it from being used in a fight. `teleports_home` (0 or 1) marks the one home item. `binding` is `none`, `soulbound` or `equip`, `sellable` (0 or 1) says whether vendors buy it, `teaches_recipe` is the recipe a recipe item teaches (see [Profession Editor](#/tools/profession-editor)), and `effect_seconds` is how long a consumable gives its `stat_*` values, with `effect_group` saying which effects replace each other. | `name`, `type`, `quality`, `equipment_slot`, `level_requirement`, `sell_price`, `restore_health`, `restore_mana`, `no_combat`, `teleports_home`, `binding`, `sellable`, `teaches_recipe`, `effect_seconds`, `effect_group`, the `stat_*` columns |
| `inventory` | What each player carries. Worn equipment does not stack: each copy is its own row, and `bound` (0 or 1) marks a copy bound to its player. | `username`, `item`, `quantity`, `equipped`, `slot`, `bag_slot`, `bound` |
| `equipment` | What each player wears, one column per slot | `username`, `helmet`, `chestplate`, `weapon` and the other slots |
| `bags` | Equipped bags | `username`, `slot_1` to `slot_4` |
| `currency` | Coins | `username`, `copper`, `silver`, `gold` |
| `mounts` | Mount definitions | `name`, `description`, `particles`, `icon` |
| `collectables` | Collected mounts and similar | `username`, `type`, `item` |
| `loot_tables`, `loot_table_items` | Loot tables and their entries | `name`, `gear_min` (how many pieces of gear every roll holds); `loot_table_id`, `item_name`, `min_quantity`, `max_quantity`, `drop_chance` |

### Spells, quests and the world

| Table | Holds | Key columns |
|-------|-------|-------------|
| `spells` | Spell definitions. See [Spells](#/engine/spells). | `name`, `damage`, `mana`, `range`, `cast_time`, `cooldown`, `effects` |
| `learned_spells` | Which player knows which spell | `username`, `spell` |
| `quests` | Quest definitions. See [Quests](#/engine/quests). | `id`, `name`, `required_level`, `xp_reward`, `repeatable` |
| `quest_prerequisites`, `quest_objectives`, `quest_rewards`, `npc_quests` | The parts of a quest | `quest_id` |
| `quest_log`, `quest_objective_progress` | Each player's quest state and progress | `username`, `quest_id` |
| `npcs` | NPCs, their position, dialog and sprites. `subname` is the title under the name, added at server start when missing. `vendor_items` is what a vendor stocks, as JSON: a list of `{ item, price }` with the price in copper. `innkeeper` (0 or 1) lets players make the NPC's inn their home. `trainer_profession` is the id of the profession it teaches and `trainer_ranks` how many of its ranks (null: every one). | `id`, `name`, `subname`, `map`, `position`, `dialog`, `quest_giver`, `vendor_items`, `innkeeper`, `trainer_profession`, `trainer_ranks` |
| `particles` | Particle definitions | `name` |
| `weather` | Weathers. See [Weather](#/engine/weather). | `name`, `temperature`, `humidity`, `wind_speed`, `wind_direction`, `precipitation`, `ambience` |
| `map_places` | What a map's world map names. See [World Map Editor](#/tools/world-map-editor). A map with no places that draws its zones has no row | `map`, `places` (JSON list of `{ name, x, y, size }`), `zones` |
| `mailbox_spots` | Mailboxes placed by hand, one row per map. See [Mailbox Editor](#/tools/mailbox-editor). Made at server start when missing. | `map`, `spots` (JSON: `[{"x", "y"}]`) |
| `crafting_recipes` | Crafting recipes. See [Profession Editor](#/tools/profession-editor). An empty `station` is made anywhere, and `learned_by` is `known`, `skill`, `trainer` or `item`. Made at server start when missing. | `id`, `name`, `station`, `materials` (JSON: `[{"item", "quantity"}]`), `result_item`, `result_quantity`, `profession_id`, `required_skill`, `learned_by`, `train_cost`, `colors` (JSON), `tools` (JSON), `craft_ms`, `xp`, `xp_gray`, `updated_at`, `updated_by` |
| `item_effects` | The effects of items each character has now, one per effect group. Written as the item is used, read as the character comes into the world | `character_id`, `effect_group`, `item`, `expires_at` (ms) |
| `crafting_known` | The recipes each character learned from a recipe item or a trainer. Made at server start when missing. | `character_id`, `recipe_id` |
| `crafting_stations` | The kinds of crafting station, with the sprite and height (px) each is drawn with. Made at server start when missing, with the six it starts with. | `id`, `label`, `sprite`, `size`, `updated_at`, `updated_by` |
| `crafting_station_spots` | Where crafting stations stand, one row per map. Made at server start when missing. | `map`, `spots` (JSON: `[{"x", "y", "station"}]`) |
| `professions` | Professions, their ranks and how skill is gained in them. Made at server start when missing. | `id`, `name`, `icon`, `description`, `kind` (`primary` or `secondary`), `start_skill`, `ranks` (JSON: `[{"name", "raise", "skill", "level", "cost"}]`), `gains` (JSON), `activities` (JSON: ids), `updated_at`, `updated_by` |
| `activities` | What professions do: the tool, the steps, the texts. See [Profession Editor](#/tools/profession-editor/activities). Made at server start when missing, with Gathering, Fishing and Crafting in it. | `id`, `name`, `builtin` (null: made in the editor), `definition` (JSON), `updated_at`, `updated_by` |
| `activity_rules` | Rule sets: what one kind of spot asks for and gives. Made at server start when missing, with one for what each gathering area gave. | `id`, `name`, `activity_id`, `profession_id` (null: anyone), `required_skill`, `tools` (JSON), `gives` (JSON: `[{"item", "chance", "min", "max", "skill"}]`), `pick` (`one` or `each`), `fail_chance`, `fail_until`, `colors` (JSON), `xp`, `xp_gray`, `creatures` (JSON: the dead creatures it is for), `skill_per_level`, `updated_at`, `updated_by` |
| `activity_tiles` | The tiles marked for activities, by tileset picture and tile id. See [Map Editor](#/tools/map-editor/activities-tab). Made at server start when missing, with a row for each tile that could be fished. | `tileset`, `tile_id`, `activity_id` (together the key), `rule_id` (null: only in zones), `zones` (1: zones can override) |
| `character_professions` | The professions each character has. Made at server start when missing. | `character_id`, `profession_id`, `skill`, `ranks_trained` |
| `fishing_grounds` | From before rule sets: read once to make a rule set of each, named in `rule_id`. On a new database it stays empty. | `id`, `name`, `profession_id`, `required_skill`, `catches` (JSON), `escape_chance`, `escape_until`, `colors` (JSON), `rule_id`, `updated_at`, `updated_by` |
| `gathering_areas` | Where gathering nodes spawn, and the objects on exact spots. See [Areas and objects](#/tools/profession-editor/areas-and-objects). Made at server start when missing. `quantity_min`, `quantity_max`, `profession_id`, `required_skill` and `colors` are from before rule sets and are no longer read. | `id`, `map`, `x`, `y`, `radius` (0: an object), `size`, `item` (what it is shown as), `rule_id`, `max_nodes`, `respawn_min_s`, `respawn_max_s`, `enabled`, `stays` |
| `tile_footprints` | The footprints players leave on each tile, by tileset picture and tile id. See [Map Editor](#/tools/map-editor). Made at server start when missing. | `tileset`, `tile_id`, `style` (`boot`, `bare` or `hole`), `color`, `opacity`, `fade_s` |
| `fishing_tiles` | From before `activity_tiles`: each row is carried over once, and `carried` says so. Not made on a new database. | `tileset`, `tile_id`, `catches` (JSON), `tools` (JSON), `ground_id`, `carried` |
| `achievements` | Achievements. See [Achievement Editor](#/tools/achievement-editor). Made at server start when missing. | `id`, `name` (unique), `description`, `icon`, `type`, `target`, `count`, `reward_item`, `reward_quantity`, `reward_mount`, `enabled` |
| `player_achievements` | Each player's progress toward each achievement. Written every 60 s and when the player leaves; a completion at once. Made at server start when missing. | `username`, `achievement_id` (together the key), `progress`, `completed_at` (ISO date text, empty until earned) |
| `classes` | Character classes. See [Class Editor](#/tools/class-editor). Made at server start when missing. | `id`, `name`, `description`, `max_health`, `max_mana`, `stat_damage`, `stat_healing`, `stat_armor`, `stat_critical_chance`, `stat_critical_damage`, `stat_avoidance`, `spells` (JSON: `[{"spell", "level"}]`), `items` (JSON: `[{"item", "quantity"}]`, the starter items; added at server start when missing), `look` (particle names, comma separated; added at server start when missing) |
| `subclasses` | The subclasses of each class. See [Class Editor](#/tools/class-editor/subclasses). Made at server start when missing. | `id`, `class_id`, `name` (unique in its class), `role`, `description`, `passive_name`, `passive_text`, `passives` (JSON), `resource` (JSON, empty for none), `spells` (JSON), `look` |
| `subclass_hotbars` | The hotbar a character had with a subclass it left. Made at server start when missing. | `character_id`, `subclass_id` (together the key), `hotbar_config` |
| `worlds` | Each world and the weather it is set to | `name`, `weather` |

### Social

| Table | Holds | Key columns |
|-------|-------|-------------|
| `friendslist` | A player's friends, comma separated | `username`, `friends` |
| `ignores` | Who each player ignores, one row per pair | `username`, `ignored`, `created_at` |
| `mutes` | Chat mutes. No `expires_at` is a mute until it is lifted. | `username`, `muted_by`, `reason`, `created_at`, `expires_at` |
| `reports` | Reports players sent about each other, with the chat lines attached | `id`, `reporter`, `target`, `category`, `details`, `chat_log`, `status`, `resolved_by`, `resolution` |
| `player_home` | Each player's home. `npc_id` is the innkeeper it was set at (empty: none, the world's spawn is used), `offset_x` and `offset_y` are where the player stood from that NPC, and `used_at` is when they last went home, in milliseconds (0: never). The hour between uses is counted from it. | `username`, `npc_id`, `offset_x`, `offset_y`, `used_at` |
| `trade_log` | Every trade two players completed. `a_gave` and `b_gave` are JSON: the items and coins each handed over. | `id`, `player_a`, `player_b`, `a_gave`, `b_gave`, `created_at` |
| `parties` | Parties: the leader and the member list. `raid` is 1 once the party has been converted to a raid group. `dungeon_choice` is JSON with the difficulties and the raid size its leader set. | `id`, `leader`, `members`, `raid`, `dungeon_choice` |
| `dungeons` | Dungeons and raids made in the [Instance Editor](#/tools/instance-editor). `sizes` is `5`, `10`, `20` or `10,20`; `multipliers` is JSON with a health and damage value per size. `modes` is JSON with the settings of Heroic and Mythic; empty means Normal only. | `id`, `name`, `map`, `type`, `sizes`, `multipliers`, `modes`, `entrance_x`, `entrance_y`, `enabled`, `portal_color` (`#rrggbb`, or empty for the type's colour) |
| `dungeon_characters` | Per character: the dungeon entries used in the current hour, the portal last entered through, and the difficulties and raid size they chose, as JSON. Removed with the character. | `character_id`, `window_start`, `used`, `portal_map`, `portal_x`, `portal_y`, `dungeon_choice` |
| `dungeon_gear` | When a character last got gear from a boss in a mode with a gear limit. Removed with the character. | `character_id`, `template_id`, `mode`, `period` |
| `battlegrounds` | Battlegrounds made in the [Instance Editor](#/tools/instance-editor/battlegrounds). `config` is JSON with the sides, rules, rewards, places and what winners can get. | `id`, `name`, `map`, `enabled`, `config` |
| `battleground_characters` | Per character: wins, losses, kills and deaths in battlegrounds. Removed with the character. | `character_id`, `wins`, `losses`, `kills`, `deaths`, `locked_until` (may queue again from then, in milliseconds) |
| `guilds` | Guilds: the leader and the message of the day. `members` is the comma list from before guild ranks, read only by the setup step that moves old guilds to `guild_members`. | `id`, `name`, `leader`, `motd`, `members`, `bank`, `rank_permissions` |
| `guild_ranks` | Each guild's ranks, 2 to 8. Rank 0 is the Guild Master; `permissions` is a bit set. | `guild_id`, `rank_index`, `name`, `permissions` |
| `guild_members` | Who is in which guild, one row per player, with their rank and notes | `username`, `guild_id`, `rank_index`, `public_note`, `officer_note`, `joined_at` |

### Creatures

| Table | Holds |
|-------|-------|
| `creature_templates` | What a creature is: level range, health, damage, speeds, loot table (and `heroic_loot_table_id` and `mythic_loot_table_id` for those dungeon modes), sprite |
| `creature_abilities` | Spells a template casts and when. `min_mode` is the easiest dungeon mode it is used in: `normal`, `heroic` or `mythic`. The `area_*` columns mark ground for the spell's cast time before it hits (shape, size, width, how many players, damage as a share of their health, and ground that goes on burning), and `warning` is the text players see. `health_from` and `health_to` are the phase of the fight it belongs to, in percent of the creature's health. `summon_template_id` and `summon_count` call creatures into the fight, with `summon_health_pct` percent of their health: they give nothing and leave when it ends. `rage_pct` is what the creature deals after it until the fight ends, in percent. The engine adds these columns to an older database when it starts |
| `creature_spawns` | Where templates spawn: map, position, respawn times, movement type |
| `creature_patrol_paths` | Patrol routes |
| `creature_link_groups` | Groups of spawns that fight together |
| `creature_spawn_pools` | Pools that limit how many spawns are active |

### Differences in the SQLite script

`src/utility/database_setup_sqlite.ts` creates the same tables with these differences:

| Table | MySQL script | SQLite script |
|-------|--------------|---------------|
| `allowed_ips`, `blocked_ips` | Not created | Created (`127.0.0.1` and `::1` are inserted as allowed) |

Apart from that, the SQLite script gives every table the same columns as the MySQL one.

An older SQLite database may lack tables and columns that were added to the script later: `bags`, `loot_tables`, `loot_table_items`, the `slot` and `bag_slot` columns of `inventory`, `bag_slots` on `items`, and the `name` and `sprite_*` columns of `npcs`. Run `bun setup-localdb` again to add them. The script is safe to run again and keeps your rows.

The two-factor columns of `accounts` (`twofa_pending` and the rest) are added by the Gateway's own setup script on both engines, so run that as well.

## Adding your own table

A plugin or a new system that needs storage follows the same three steps as the built in systems:

```ts title="A cached table of your own"
import query from "@engine/controllers/sqldatabase";
import { rowCache, turns } from "@engine/services/datacache";

type Score = { username: string; points: number };

// 1. The one place that reads the database
const rows = rowCache<Score>("my_plugin_scores", async (username) => {
  const result = await query<Score>("SELECT username, points FROM my_plugin_scores WHERE username = ?", [username]);
  return result[0] ?? null;
}, { perPlayer: true });

const oneAtATime = turns();

export const scores = {
  // 2. Reads only touch the cache
  async get(username: string): Promise<number> {
    return (await rows.get(username))?.points ?? 0;
  },

  // 3. Writes: database first, then the cache. Drop the cached row if the write throws.
  async add(username: string, points: number): Promise<number> {
    return oneAtATime(username, async () => {
      const next = (await scores.get(username)) + points;
      try {
        // MySQL syntax, as the built in currency system uses
        await query(
          "INSERT INTO my_plugin_scores (username, points) VALUES (?, ?) ON DUPLICATE KEY UPDATE points = ?",
          [username, next, next]
        );
      } catch (error) {
        await rows.drop(username);
        throw error;
      }
      await rows.set(username, { username, points: next });
      return next;
    });
  },
};
```

Create the table itself once, for example from your plugin's `register` function with a `CREATE TABLE IF NOT EXISTS` statement. See [Plugins](#/engine/plugins).

---
title: Game Settings
description: Change the game-wide values staff can tune: the XP curve, max health and mana, speeds, regen, mail and trade limits, auction house terms, chat limits, party sizes, loot and corpse times, respawn and weather.
order: 125
---

The game settings editor changes values that apply to the whole game, from inside the game. Every setting starts at the value the game always used, so nothing changes until you save one. Resetting a setting puts its default back.

## Opening it

```text title="Chat command"
/gs
/gamesettings
```

The editor opens in its own window at route `/game-settings`. Typing the command again closes it. The staff bar has a Game Settings button that sends `/gs` for you.

## Permission

Any one of these lets you in:

- The admin role
- `tools.gamesettings` or `tools.*`
- `server.admin` or `server.*`

They are read from the permissions copied to you at login, and checked again on every packet the editor sends. A refused packet answers "You don't have permission to use the game settings editor."

## The window

The editor uses the shared workbench described in [Tools Overview](#/tools/overview/the-editor-workbench). The side pane lists the sections, with the search field filtering them as you type. A section with unsaved changes is tagged **Unsaved**. Pick a section to see its settings on the right.

Each setting shows its name, a line saying when the change applies, the value, and `Default: X` with a **Reset** button. Reset is off while the setting holds its default. A setting someone has changed also says who set it.

**Save** saves every changed setting of the open section. They are sent one at a time, in the order shown, and the first one the server refuses stops the rest. The refused setting shows the server's reason under it. The ones saved before it stay saved. Changes you have not saved are kept when you pick another section, and when another admin saves a setting and the list reloads.

## Sections and values

The ranges below are what the server accepts. The window's own checks are only a convenience; the server decides.

### Progression

| Setting | Default | Notes |
| --- | --- | --- |
| XP to next level | `floor(100 * 1.1 ^ (level - 1))` | Formula |
| Max health | `100 + level ^ 1.5 * 5` | Formula |
| Max mana | `100 + level ^ 1.5 * 3` | Formula |
| Level cap | 0 (no cap) | Whole number, 0 for no cap |
| Subclass level | 10 | 1 to 1000. The level at which a character chooses a subclass, when their class has any. |
| Time to activate a subclass (seconds) | 10 | 0 to 60. How long a character casts, standing still and out of combat, to activate a subclass: their first one and every change. |
| Price to change subclass (copper) | 0 | 0 to 10000000. The first choice is free. |
| Talent level | 10 | 1 to 1000. The level that brings the first talent points, for subclasses that have a talent tree. |
| Talent points per level | 1 | 0 to 100. How many points each level from the talent level on brings. 0.5 is one every second level. Each subclass has them all for its own tree. |
| Price to change talents (copper) | 0 | 0 to 10000000. What applying talents costs when spent points are taken back. New points are free. |

The three formulas come first, then the level cap and the subclass settings, then one table with what the formulas give at each level: the XP to leave it, the XP needed in all to reach it, the health and the mana. The table follows the formulas as you type. It goes up to the saved level cap, or to level 60 without one. **Key levels** shows levels 1 to 10, every fifth level after them and the last. **Every level** shows them all. A formula the server cannot use leaves its column empty and says why under the field.

### Movement

| Setting | Default | Range |
| --- | --- | --- |
| Walk speed (px/s) | 180 | 30 to 900 |
| Mount speed multiplier | 1.35 | 1 to 5 |
| Ghost speed multiplier | 1.35 | 0.5 to 5 |

Walk speed times the larger of the mount and ghost multipliers must be at most 900 px/s (30 px a tick), so a step cannot pass through a wall.

### Combat and regen

| Setting | Default | Range |
| --- | --- | --- |
| Health regen (% per tick) | 1 | 0 to 100 |
| Mana regen in combat (% per tick) | 5 | 0 to 100 |
| Mana regen out of combat (% per tick) | 5 | 0 to 100 |
| Spell particles on one target | 8 | 0 to 40 |
| Particles on all others at once | 1200 | 0 to 20000 |
| Characters whose class look shows | 20 | 0 to 200 |
| Combat flag (seconds) | 5 | 0 to 600 |
| Tab targeting, how far around (degrees) | 360 | 30 to 360 |
| Tab targeting starts over after (seconds) | 8 | 1 to 120 |
| Stun immunity after a stun (seconds) | 15 | 0 to 300 |
| Most damage from one player (% of health) | 0 | 0 to 100 |
| Most damage from one player, within (seconds) | 5 | 1 to 20 |
| Damage beyond that limit (%) | 10 | 0 to 100 |
| Healing in a fight with players (%) | 100 | 0 to 100 |
| Healing in a fight with players, for (seconds) | 10 | 1 to 60 |
| Resurrection sickness (minutes) | 15 | 0 to 240 |
| Sickness health multiplier | 0.8 | 0.1 to 1 |
| Sickness stat multiplier | 0.9 | 0.1 to 1 |
| Instant spell time (seconds) | 1.5 | 0.5 to 10 |
| Wait between consumables (seconds) | 30 | 0 to 3600 |
| Death ends item effects (0 no, 1 yes) | 0 | 0 or 1 |
| Critical heal multiplier | 1.5 | 1 to 10 |
| Creature spell damage per level (lowest) | 0.8 | 0 to 50 |
| Creature spell damage per level (highest) | 1.8 | 0 to 50 |
| Armor that effects take from creatures (%) | 30 | 0 to 75 |
| Creature chase speed, at least (x player walk speed) | 1.25 | 0 to 5 |
| Creatures never give up in dungeons (1 on, 0 off) | 1 | 0 or 1 |
| Space between creatures on one player (px) | 28 | 0 to 200 |

A spell a creature casts adds between the two creature spell amounts, times the creature's level past 1, to the spell's own damage or heal. Creatures fight only with their abilities, so these set how hard every creature hits.

**Armor that effects take from creatures** is how much armor a creature counts as having when a spell or a talent reduces it. At 30, taking half of it away is a little over a fifth more damage. At 0, reducing the armor of creatures does nothing.

**Creature chase speed, at least** is the slowest any creature runs after a player, times **Walk speed (px/s)**. Above 1, a player on foot cannot outrun a creature. A creature whose own run speed is higher keeps it, and slows still work. 0 leaves each creature its own run speed.

**Tab targeting, how far around** is which enemies the Tab key reaches, about the way the player faces: 360 is every side, 90 only those before them. Each press goes to an enemy that had no turn yet; **Tab targeting starts over after** so long without a press.

**Stun immunity after a stun** is how long a player cannot be stunned again once a stun on them is over, whether by a player or a creature. No other stun counts while one runs, so nobody can be held by one stun after another. 0 turns it off.

**Most damage from one player** keeps a player from dying to one enemy at once. At 50, one player can take half of another's max health within the seconds of the next setting. Of anything beyond it only **Damage beyond that limit** is left. Each enemy counts alone, so two can still kill faster than one. Damage from creatures is not limited. 0 turns it off.

**Healing in a fight with players** is what heals are worth on a player whom another player hurt within the seconds of the next setting. Shields and healing against creatures are not changed. 100 turns it off.

**Particles on all others at once** is the most particles that spell effects and class looks on all other characters in view give off together. The trails of their spells in flight may be as many again, and so may all spells that lie on the ground. In a crowd each then shows fewer, so large battles stay smooth. 0 sets no limit.

**Characters whose class look shows** is how many characters near a player show the look of their class or subclass, the nearest first. The player's own always shows.

**Space between creatures on one player** is how far apart creatures that fight the same player stand. Each takes a place of its own round the player, and creatures that run side by side step apart. 0 lets them stand on one spot.

With **Creatures never give up in dungeons** on, a creature inside a dungeon has no leash range and never drops a player it cannot reach. It turns to one it can reach first. It resets once every player it fights is dead, hidden or gone from the dungeon.

The instant spell time is not a cooldown and does not space casts apart. It is the cast time an instant spell counts as when its bonus from stats is worked out: a spell scales with max(this, its cast time) / 3.5.

### Inventory and economy

All are whole numbers.

| Setting | Default | Range |
| --- | --- | --- |
| Mailbox reach (px) | 120 | 1 to 1200 |
| Items per mail | 12 | 1 to 120 |
| Mailbox size | 100 | 1 to 1000 |
| Mail subject length | 64 | 1 to 64 |
| Mail body length | 500 | 1 to 5000 |
| Postage (copper) | 30 | 0 to 300 |
| Mail lifetime (days) | 30 | 1 to 300 |
| Trade reach (px) | 120 | 1 to 1200 |
| Items per trade side | 8 | 1 to 80 |
| Trade accept delay (ms) | 2000 | 0 to 20000 |
| Crafting station reach (px) | 120 | 1 to 1200 |

### Professions

All are whole numbers.

| Setting | Default | Range |
| --- | --- | --- |
| Primary professions | 2 | 0 to 20 |
| Trainer reach (px) | 120 | 1 to 1200 |

### Activities

| Setting | Default | Range |
| --- | --- | --- |
| Timing bar: slowest connection (ms) | 1000 | 100 to 5000, a whole number |

How late a press of a [timing bar](#/tools/profession-editor/timing-bar) may come in and still count for when the player made it (`timingBarLagMs`). Higher is kinder to slow connections. It applies from the next timing bar.

Primary professions is how many a player can have at once. It applies to the next one learned: lowering it takes none away. Secondary professions do not count. Everything else about a profession is set on it, in the [Profession Editor](#/tools/profession-editor).

### Auction house

All are whole numbers. The deposit is fixed when an item is listed, so a change to the deposit settings applies to auctions listed from then on. The cut is fixed the same way: a change to it applies to auctions listed from then on, and listings keep the cut they were listed with.

| Setting | Default | Range |
| --- | --- | --- |
| Auction cut (%) | 5 | 0 to 50 |
| Auction deposit (% per 12h) | 1 | 0 to 50 |
| Least auction deposit (copper) | 10 | 0 to 100 |
| Auctions per player | 20 | 1 to 200 |
| Highest auction price (gold) | 100000 | 1 to 1000000 |

The cut is the share of the sale price the house keeps. The deposit is taken when a listing is posted: the deposit percent of the price, or the least deposit if that is more, for each 12 hours the listing runs. A 2 or 6 hour listing pays that share of the 12 hour deposit, rounded down to the copper, and never less than 1 copper. It is forfeited when the listing is cancelled or expires. See [Auction House](#/player-guide/auction-house) for how players see it.

### Social and chat

All are whole numbers.

| Setting | Default | Range |
| --- | --- | --- |
| Chat message length | 500 | 50 to 2000 |
| Chat messages per window | 5 | 1 to 100 |
| Chat rate window (ms) | 3000 | 100 to 60000 |
| Party size | 5 | 2 to 40 |
| Raid size | 20 | 2 to 200 |

Raid size cannot be below the party size, and party size cannot be above the raid size. To raise both, save the raid size first.

### Loot and corpses

| Setting | Default | Range |
| --- | --- | --- |
| Loot pickup radius (px) | 100 | 10 to 1000 |
| Ground loot lifetime (minutes) | 30 | 1 to 1440 |
| Loot list row (seconds) | 5 | 1 to 60 |
| Loot list rows | 6 | 1 to 20 |
| Corpse with loot (seconds) | 300 | 10 to 3600 |
| Empty corpse (seconds) | 60 | 10 to 3600 |
| Spirit Healer name | Spirit Healer | 1 to 40 characters |
| Respawn time multiplier | The creatures' configured multiplier, 1 unless set | 0.05 to 20 |

### Dungeons

| Value | Default | Allowed range |
| --- | --- | --- |
| Hour the gear limits reset (UTC) | 8 | 0 to 23, whole number |
| Day the weekly gear limits reset (0 Sunday to 6 Saturday) | 2 | 0 to 6 |
| Pieces of gear from a raid boss | 5 | 0 to 20 |
| Pieces of gear from a dungeon boss | 1 | 0 to 20 |
| Group finder (1 open, 0 closed) | 1 | 0 or 1 |
| Tanks in an Easy group | 1 | 0 to 5 |
| Healers in an Easy group | 1 | 0 to 5 |
| Damage dealers in an Easy group | 3 | 1 to 5 |
| Tanks in an Easy raid | 2 | 0 to 10 |
| Healers in an Easy raid | 4 | 0 to 10 |
| Time to answer the ready check (s) | 40 | 5 to 300 |
| Place in the queue kept while away (s) | 120 | 0 to 3600 |
| Levels below a dungeon a player may queue at | 3 | 0 to 100 |

Each piece of gear from a boss goes to a random player of the group, one each at most, and everyone else gets only money.

The gear limits themselves are set for each dungeon and mode in the [Instance Editor](#/tools/instance-editor). The three role counts of an Easy group together should come to the party size and fit the dungeons. An Easy raid is as large as the raid's largest size, and damage dealers fill what its tanks and healers leave. The last value counts only on Normal: the harder modes have a level of their own.

### Battlegrounds

| Value | Default | Allowed range |
| --- | --- | --- |
| Battlegrounds (1 open, 0 closed) | 1 | 0 or 1 |
| Time to enter a battle (s) | 60 | 10 to 600 |
| Time a skeleton stays after respawning (s) | 5 | 0 to 600 |
| Reach of a flag (px) | 80 | 16 to 400 |
| Resilience for 1% less damage from players | 10 | 0.1 to 10000 |
| Most damage Resilience takes off (%) | 30 | 0 to 90 |

Everything about one battleground (its sides, places, numbers, rewards and gear) is set on the **Battlegrounds** tab of the [Instance Editor](#/tools/instance-editor/battlegrounds). Closing the battlegrounds here lets battles that are running go on.

### World

| Setting | Default | Range |
| --- | --- | --- |
| NPC talk pause (seconds) | 8 | 0 to 300, whole number; 0 does not stop them |
| NPC talk reach (pixels) | 60 | 16 to 400, whole number; how near a player must stand to talk to an NPC |
| Dragged player height (pixels) | 14 | 0 to 100, whole number; how high a player hangs while an admin drags them |
| Dragged player wiggle (degrees) | 9 | 0 to 45, whole number; how far they swing from side to side while carried about |
| Dragged player sway when held still (degrees) | 1.5 | 0 to 45; how far they sway, slowly, while held in one place, 0 to hang still |
| NPC give way distance (pixels) | 32 | 0 to 200, whole number; 0 turns it off |
| NPC day begins (hour) | 6 | 0 to 24, by the game's clock |
| NPC night begins (hour) | 20 | 0 to 24; the same as the day hour turns nights off |
| NPC hours spread (minutes) | 60 | 0 to 240, whole number |
| Party on the world map (seconds) | 1 | 0 to 60, whole number; 0 turns it off |
| Character shadows by day (%) | 35 | 0 to 100, whole number |
| Character shadows in the dark (%) | 12 | 0 to 100, whole number |
| Shadows thrown by lights (%) | 85 | 0 to 100, whole number; 0 throws none |
| Character shadow length (%) | 60 | 0 to 200, whole number; 0 leaves only the shade under the feet |
| Character shadow softness (pixels) | 2.5 | 0 to 10; 0 gives a sharp edge |
| Farthest zoom | 2 | 1 to 4, times the world's normal size; how far players can zoom out on a computer. Only zooms that give every pixel of the art the same whole number of screen pixels are used, so 1.5 becomes 2 on most screens |
| Farthest zoom on phones and tablets | 1 | 1 to 4, times the world's normal size; the next pixel-perfect zoom is used here too |
| Closest zoom | 3 | 1 to 6, times the world's normal size; how far players can zoom in |
| Nameplate text size (pixels) | 17 | 8 to 32, in pixels of the screen, the same at every zoom; the health, the spell being cast and the guild or title under the feet are a little smaller |
| Nameplate text size on phones and tablets (pixels) | 12 | 8 to 32 |
| Nameplate width (pixels) | 150 | 40 to 300: how wide the health bar and the cast bar over a head are |
| Nameplate width on phones and tablets (pixels) | 104 | 40 to 300 |
| Other nameplates while a player has a target (%) | 20 | 0 to 100: how clear the nameplates of everyone but the target are; 100 does not fade them |
| Chat bubble size (pixels) | 18 | 8 to 32, in pixels of the screen, the same at every zoom: what players and NPCs say over their heads |
| Chat bubble size on phones and tablets (pixels) | 13 | 8 to 32 |
| Warp preload range (px) | 500 | 0 to 5000, whole number; 0 sends nothing ahead |
| Weather cycle (minutes) | 30 | 1 to 1440, whole number |

### Maps

The colors of the minimap and the world map. A color is picked from the swatch or typed as `#rrggbb`.

| Setting | Default |
| --- | --- |
| Dungeon icon color | `#1448be` |
| Raid icon color | `#0e7a2c` |
| House icon color | `#c8553d` |
| Cave icon color | `#5b6270` |
| Inn icon color | `#d99a2b` |
| Merchant icon color | `#3d8f62` |
| Group destination icon color | `#d8362a` |
| Zone colors by kind | `grassland #6f9a45, forest #3f7440, rock #8a6848, desert #dcb96e, snow #dfe8ee` |

The light shades of a dungeon's or raid's swirl, and the color its name is written in, are worked out from its color.

"Zone colors by kind" is a list: each kind of zone with its color, with commas between them. A kind is one lower-case word. The kinds listed are offered in the zone map of the [map editor](#/tools/map-editor). A zone with a World map color of its own keeps it, and a zone whose kind is not listed shows the map's own tiles.

## Formulas

XP to next level, max health and max mana are formulas in `level`. A formula is text of at most 200 characters, worked out for a character's level.

- The variable is `level`.
- Numbers may have a decimal point.
- Operators: `+`, `-`, `*`, `/`, `%` and `^` (power), with brackets.
- Functions: `min`, `max`, `pow`, `floor`, `ceil`, `round`, `abs`, `sqrt`, `log` and `exp`. `min` and `max` take any number of values.

```text title="Examples"
floor(100 * 1.1 ^ (level - 1))
100 + level ^ 1.5 * 5
max(50, round(sqrt(level) * 40))
```

The result is rounded down. The server checks a formula at every level from 1 to the top a character can reach. With a level cap, that is every level up to the cap. With no level cap, the XP formula is checked to be finite at every level up to 1000, and to fit up to level 178, where the default curve's target stops fitting; a steeper curve with no level cap is refused. Max health and max mana are checked up to the larger of 1000 and the highest level the XP curve lets a character reach (at most 100000). At each level the result must be a finite number inside the setting's range: at least 1, and no more than 2147483647, the largest value the stats table holds. A max health or max mana value above that limit is held at it in play.

Under each formula a table shows its values for levels 1 to 20, and for the level cap when it is higher. It follows what you type, a moment after the last key. A formula the server cannot use shows its reason under the field instead of a table, and nothing is saved by looking.

### The XP curve and the level cap

- With a level cap, the XP curve is checked at every level up to the cap. The cap itself cannot be higher than the last level whose XP target fits.
- With no level cap, levelling stops at the last level whose XP target still fits in the stats table, which is level 178 for the default curve. A character there shows a full XP bar and cannot go higher. A steeper curve is refused unless a level cap is set.
- The same check applies whichever way a value is saved: a level cap is held to the XP curve in force, and an XP curve to the cap in force.
- Turning the cap off (0) is allowed only when the XP curve fits without a cap.
- Resetting a setting is refused if its default would not hold with the other values. The reason starts "The default would not hold:".

## When changes apply

A saved value is live at once on the game server, and each setting takes effect where it is next used.

| Setting | Applies |
| --- | --- |
| XP to next level, max health, max mana | At each character's next level-up |
| Level cap | From the next XP gain |
| Subclass level | At once |
| Time and price to change subclass | From the next change |
| Talent level and points per level | When a player next opens the window, gains a level or logs in |
| Price to change talents | From the next change |
| Particles on all others at once | At once |
| Characters whose class look shows | At once |
| Walk, mount and ghost speed | After the current walk, from the next step |
| Party size and raid size | On new joins and invites |
| Respawn time multiplier | On the next respawn schedule |
| Resurrection sickness settings | On the next death |
| Spirit Healer name and the colors under Maps | At once, for everyone in the game |
| Every other setting | From its next use, as the line under it says |

## Saving

| Action | Packet | Server behaviour |
| --- | --- | --- |
| Open | `GAME_SETTINGS_EDITOR_LIST` | Sends every section and setting, with its value, default, range and whether it is changed |
| Save | `GAME_SETTINGS_EDITOR_SAVE` | Validates one setting and stores it, with your name and the time |
| Reset | `GAME_SETTINGS_EDITOR_RESET` | Removes the stored value so the default applies again |
| Formula table | `GAME_SETTINGS_EDITOR_PREVIEW` | Checks a formula and answers with its values; saves nothing |

Open is answered with `GAME_SETTINGS_EDITOR_DATA`. Save, Reset and the formula table are answered with `GAME_SETTINGS_EDITOR_RESULT`. A refused save names the setting that needs fixing. After a successful change, every other online account that may use the editor receives `GAME_SETTINGS_EDITOR_UPDATED` and its list reloads.

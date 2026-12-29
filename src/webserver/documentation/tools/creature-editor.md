---
title: Creature Editor
description: Edit creature templates, their abilities and spawn points, and the patrol paths, link groups and spawn pools they use.
order: 90
---

The creature editor is four editors in one window. Creatures are the large record: each has stats, an appearance, rewards, a list of abilities and a list of spawn points. Patrol paths, link groups and spawn pools are the small records that spawn points refer to. This page walks through all four, the tools that act in the game window, and how saving works.

## Opening it

```text title="Chat command"
/ce
/creatureeditor
```

The editor opens in its own window at route `/creature-editor`. Typing the command again closes it.

## Permission

Any one of these lets you in:

- The admin role
- `tools.creature_editor` or `tools.*`
- `server.*`

The same rule is applied to every packet the editor sends. A refused packet answers "You don't have permission to use the creature editor."

## The window

The editor uses the shared workbench described in [Tools Overview](#/tools/overview/the-editor-workbench), with one addition: the kinds of record are listed above the record list.

| Kind | What it is |
| --- | --- |
| Creatures | The templates every creature in the world is made from |
| Patrol paths | Routes a spawn can walk |
| Link groups | Sets of spawns that are pulled into a fight together |
| Spawn pools | How many creatures a group of spawn points keeps alive |

Each kind shows how many records it has. Up and Down move through the kinds. The search field, the New button and the list all follow the kind in view. Switching kind with unsaved changes asks whether to save, discard or stay.

### The creature list

Creatures are grouped by where their spawn points are, then by rank. Everything starts closed. Click a heading, or press Right and Left on it, to open and close it. The number on a heading is how many creatures are under it.

| Group | What is in it |
| --- | --- |
| A zone | Creatures with a spawn point in that zone. The map it is on stands under its name. Where zones overlap, the smallest one counts |
| A map | Creatures on a map without zones, or outside the zones of a map that has them |
| A dungeon or raid | Creatures of that dungeon or raid, by the name set in the Instance Editor |
| No spawn points | Creatures not placed anywhere yet |

Inside each group the ranks follow in this order: Normal, Elite, Rare, Rare elite, Boss. Ranks without a creature are left out. A creature placed in several zones is listed in each of them. The rare creature of a spawn pool is listed where the pool's spawn points are.

The search also finds a zone, map or dungeon by its name. While you search, every group with a match is open. The headings above the creature you have open are shown in the accent color, so you can find it again when they are closed.

Under the list is the switch **Debug overlay in the game window**. It draws spawn markers, aggro and leash circles and the live threat list over the game world while you work.

## Creatures

A creature has five tabs: General, Appearance, Rewards, Abilities and Spawns. The **At a glance** card beside the form describes the creature as its fields stand.

### General tab

**Identity**

| Field | Notes |
| --- | --- |
| Name | The creature's name |
| Title | Shown under the name, like `<Blacksmith>` |
| Rank | Normal, Elite, Rare, Rare elite or Boss |
| Type | Beast, Humanoid, Undead, Elemental, Demon, Dragonkin, Critter or Mechanical |
| Minimum level, Maximum level | Each spawn picks a level between the two |

**Combat**

| Field | Notes |
| --- | --- |
| Stance | Aggressive attacks players who come close. Neutral fights back. Passive never fights back, and runs when hit at or below its flee health. |
| Health at level 1 | Its base health |
| Health per level | Added for each level above 1 |
| Armor | |
| Keeps its distance | Stops at range instead of closing in |

**Movement**

| Field | Unit | Notes |
| --- | --- | --- |
| Walk speed | yd/s | Used when idle, wandering or patrolling |
| Run speed | yd/s | Used when chasing or fleeing. It never chases slower than **Creature chase speed, at least** in the [game settings](#/tools/game-settings). 0 means it does not chase |
| Leash range | yards | How far it chases from where the fight started before resetting. Empty means the usual 60. Not used inside a dungeon, where creatures never give up unless a [game setting](#/tools/game-settings) turns that off. |
| Can move | switch | On by default. Off means it stays where it spawned, even in a fight: it never wanders, patrols, chases or flees. A player who stays past its leash range for 5 seconds drops out of the fight. |

**Awareness**

| Field | Unit | Notes |
| --- | --- | --- |
| Aggro radius | yards | Empty means the usual 20. It grows or shrinks 1 yard per level of difference to the player. |
| Assist radius | yards | Idle allies this close join in when it is pulled: those of its own creature type, and in a dungeon or raid all kinds |
| Call for help radius | yards | Idle allies this close join in when it flees |

**Fleeing and recovery**

| Field | Unit | Notes |
| --- | --- | --- |
| Flee at health | % | 0 means it never flees |
| Flee duration | ms | |
| Regenerates out of combat | switch | |

**Exceptions** holds the Flags, as tick boxes, for creatures that do not behave as creatures usually do:

| Flag | Effect |
| --- | --- |
| Cannot be taunted | Taunt effects do not work on it |
| Immune to stun | Stuns do not affect it |
| Immune to root and slow | Roots and slows do not affect it |
| Immune to push and pull | Spells that push or pull leave it where it stands |
| Gives no XP | Killing it gives no experience |
| No leash | It does not reset when dragged far from where the fight started |
| Never flees | It never flees, whatever its stance or health |
| Can swim | Marked as able to swim |
| Detects stealth | It notices stealthed players |
| No social aggro | It neither calls allies nor answers their calls |

### Appearance tab

**Sprite**

| Field | Notes |
| --- | --- |
| Sprite type | Animated is built from sprite sheets, like a player. Static is one still image. None draws a plain placeholder body. |
| Body sheet, Head sheet | For an animated creature |
| Static image | For a static creature |
| Scale | 1 is normal size. Bigger creatures also reach further in melee. |

**Worn layers** appear for an animated creature: Helmet, Shoulders, Neck, Gloves, Chest, Boots, Pants and Weapon, in the slots players wear them.

### Rewards tab

| Field | Notes |
| --- | --- |
| XP multiplier | 1 is the normal XP for its level |
| Loot table | Items rolled into its corpse. Tables are made in the [Loot Editor](#/tools/loot-editor). |
| Heroic loot table | Used instead in a Heroic dungeon. Empty means the same as Normal. |
| Mythic loot table | Used instead in a Mythic dungeon. Empty means the same as Heroic. |
| Minimum money, Maximum money | Dropped as coins. Each kill gives an amount picked between the two. |

### Abilities tab

What the creature casts in a fight, and when. A creature has no auto attack, so everything it deals comes from here: give each one a basic attack on a short timer as well as its specials. "Add ability" adds one. Each ability folds open to its fields.

| Field | Notes |
| --- | --- |
| Spell | A spell from the [Spell Editor](#/tools/spell-editor) |
| Trigger | When it is used, see below |
| Health threshold | Percent. Only used by the low health trigger. |
| Target | Who it is cast on, see below |
| Minimum and Maximum initial delay | Milliseconds. Wait before the first use, picked between the two. |
| Minimum and Maximum cooldown | Milliseconds. Wait between uses, picked between the two. |
| Chance | Percent. How often it is cast when its turn comes. |
| Max range | Yards. 0 uses the spell's own range. |
| Priority | When several are ready at once, the highest goes first |
| Damage | Percent of what the spell deals or heals by itself: 200 is twice as hard. The same spell can be light from one creature and heavy from another. |
| Interruptible | Whether the cast can be interrupted |
| Marked area | None for an ability that hits its target. Otherwise the shape of the ground it marks, see below. |
| Dungeon mode | In which dungeon modes it is used: all, Heroic and up, or Mythic. Outside dungeons only abilities set to all are used. |
| Area size | Yards. The radius, or how long a cone or a line is. |
| Area width | A line's width or a ring's safe middle in yards, a cone's in degrees |
| Players marked | How many are marked, for a random or the farthest target |
| Area damage | Percent of the player's maximum health. 0 uses the spell's damage. |
| Keeps burning for, Burns every, Burning damage | Ground that stays after the hit: how long, how often it hurts, and for what percent of the player's health |
| Warning | The text players near see while it is cast |
| The mark stays on its player | The mark moves with the player until it lands. Marks like these add up on players who stand together. |

| Trigger | Fires |
| --- | --- |
| On a timer, in a fight | Repeatedly during combat |
| Once its health is low | When health drops below the threshold |
| When a fight starts | On aggro |
| When it dies | On death |
| When it gives up and resets | On evade |
| While its target is casting | To answer a cast |
| On a timer, out of a fight | Repeatedly while idle |

| Target | Meaning |
| --- | --- |
| Its current target | The player it is attacking |
| A random player it is fighting | Anyone on its threat list |
| A random player, not its current target | Anyone but the one it is attacking |
| The farthest player it is fighting | |
| Every player it is fighting | Marks each of them. Only for an ability with a marked area. |
| The most wounded creature nearby | For heals |
| Itself | |

#### Marked ground

An ability with a marked area shows players where it will land and hits whoever is still there. The spell's cast time is the time they have to answer, so give the spell one of a few seconds. How to answer depends on the shape:

| Shape | What players do |
| --- | --- |
| Circle round the creature | Run away from it |
| Circle round players | Step off the mark. When the marks stay on their players, spread out. |
| Ring | Get in close: the middle is safe |
| Cone | Get out from in front of the creature |
| Line | Step out of the lane |
| Everything in sight | Hide behind a wall or a pillar. No ground is marked, the creature only glows, so give it a warning text. |
| Shared circle | Stand in it together: the damage is split between all in it |

#### Calling others and frenzy

| Field | Notes |
| --- | --- |
| Calls a creature | The creature that joins the fight. It gives no loot or experience, and leaves when the fight ends. |
| How many it calls | How many of them appear each time the ability is used |
| Health of those it calls | Percent of the health such a creature has. 30 makes helpers that fall quickly, 100 changes nothing. |
| Own damage after it | Percent of what the creature deals from then on, until the fight ends. Use it for a frenzy near the end. |

Abilities are saved together, with the creature.

### Spawns tab

**Spawn points** lists where this creature appears in the world. Pick one to change it, or press "New spawn point".

| Group | Field | Notes |
| --- | --- | --- |
| Where | Map, X, Y, Facing | Where it stands and which way it faces |
| Respawn | Minimum respawn, Maximum respawn | Seconds. Each respawn waits a time picked between the two. |
| Respawn | Layers | Per layer: one creature on every layer. Shared: one creature all layers see. See [AOI and Layers](#/engine/aoi-and-layers). |
| Movement | Movement | Idle, Wander or Patrol |
| Movement | Wander radius | Yards. Only used with wander movement. |
| Movement | Patrol path | Only used with patrol movement. The path has to be on this spawn's map. |
| Grouping | Link group | Linked spawns are pulled together |
| Grouping | Spawn pool | Its pool sets how many creatures are alive across the pool's spawn points |

Two buttons act in the game window:

- **Place in world.** Press it, then click in the game window where the creature should stand. The map and position are set from that click. Escape in the game cancels.
- **Go to.** Moves your character to the saved spawn point, on its map.

A spawn point belongs to a saved creature. On a new creature, the tab offers "Save creature" first.

## Patrol paths

| Field | Notes |
| --- | --- |
| Map | The map the path is on |
| Loop | On: walks from the last point back to the first. Off: walks back and forth. |
| Between points | Continuous: walks through the points without stopping. Pause at each: stops for the pause length at every point. |
| Pause length | ms. How long it stops at each point when it pauses between points. |
| Pause at end points | ms. An extra stop at the first and last point, also when walking continuously. 0 for none. |
| Points | Where it walks, in order, and how long it stops at each |

At each point the creature stops for the longest of: the point's own wait, the pause length (when it pauses at each point), and the end pause (at the first and last point). When all of them are 0 it heads for the next point without stopping.

The **Shape** card beside the form draws the points in the order they are walked.

**Draw path** lets you click the path into the world: press the button, then click in the game window to add points after the existing ones. They appear in the editor as you click.

| In the game window | Result |
| --- | --- |
| Click | Adds a point |
| Shift + click | Adds a point with a 2 second wait |
| Enter or Escape | Finishes drawing |

While a patrol path is open in the editor, its points are drawn in the game window whenever you are on its map. Drag a point to move it. The move shows in the editor's point list as an unsaved change.

The path takes the map you are standing on. Saving also finishes drawing.

## Link groups

A link group has one field, Name. Spawns in the same link group are pulled together: attack one and the others join.

## Spawn pools

| Field | Notes |
| --- | --- |
| Max alive at once | How many creatures the pool keeps alive. A pool with fewer spawn points than this gives its points extra creatures, which stand around the point. |
| Rare chance | Percent. Chance a respawn is the rare creature instead. Never two rares at once. |
| Rare creature | The creature that appears on a rare roll |

## Saving

Each kind has its own save and delete packet. A creature's abilities and its open spawn point are saved by their own requests when you press Save.

| Action | Packet |
| --- | --- |
| Open and reload | `CREATURE_EDITOR_LIST` |
| Close | `CREATURE_EDITOR_CLOSE` |
| Save or delete a creature | `CREATURE_EDITOR_SAVE_TEMPLATE`, `CREATURE_EDITOR_DELETE_TEMPLATE` |
| Save a creature's abilities | `CREATURE_EDITOR_SAVE_ABILITIES` |
| Save or delete a spawn point | `CREATURE_EDITOR_SAVE_SPAWN`, `CREATURE_EDITOR_DELETE_SPAWN` |
| Save or delete a patrol path | `CREATURE_EDITOR_SAVE_PATH`, `CREATURE_EDITOR_DELETE_PATH` |
| Save or delete a link group | `CREATURE_EDITOR_SAVE_LINKGROUP`, `CREATURE_EDITOR_DELETE_LINKGROUP` |
| Save or delete a spawn pool | `CREATURE_EDITOR_SAVE_POOL`, `CREATURE_EDITOR_DELETE_POOL` |
| Go to a spawn point | `CREATURE_EDITOR_ACTION` with action `goto` |

The server validates every save and answers with `CREATURE_EDITOR_RESULT`. A refused save comes back as sentences. The editor shows them at the top of the page, marks the fields they are about and points at the tab. After a successful change, other admins with the editor open receive `CREATURE_EDITOR_UPDATED`.

Changes apply to the running world without a restart.

## Tips

- Build in this order: loot table, creature, patrol path or link group if needed, then spawn points. Each step only refers to things that already exist.
- Leave Leash range and Aggro radius empty unless a creature needs to be different. The defaults of 60 and 20 yards suit most.
- Turn on the debug overlay while placing spawns. The aggro circles show at once whether two packs will pull together.
- Use a spawn pool with a rare creature for named enemies: several spawn points, one alive at a time, and a small rare chance.
- For a boss, set the flags "Immune to stun" and "Cannot be taunted" only if the fight is designed around it. They remove tools players rely on.
- Quests with a Kill objective refer to the creature. Check the [Quest Editor](#/tools/quest-editor) before deleting one.

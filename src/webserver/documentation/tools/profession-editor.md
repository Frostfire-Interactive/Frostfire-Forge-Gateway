---
title: Profession Editor
description: Make professions and the activities they are made of, with their tools, steps, animations, rewards and places in the world, and the recipes and stations that go with them.
order: 49
---

One window for professions and everything players do with them. It has four parts: **Professions**, **Activities**, **Stations** and **Placement**. Recipes, rule sets, areas and objects are inside the profession they belong to.

Players craft at stations that stand on the map, such as a forge or a loom. Walking up to one and pressing interact, or clicking it, opens a window of the recipes the player knows there. A recipe can also be made anywhere, from the professions window (`J`).

## Opening it

```text title="Chat command"
/professions
```

The editor opens in its own window at route `/profession-editor`, against the right edge of the screen so the world stays in view. Typing the command again closes it.

## Permission

The admin role, `tools.profession_editor`, `tools.*`, `server.admin` or `server.*`. It covers every part of the window. Anyone else is told "You don't have permission to use this command".

The permission is read from the database on every packet, so granting or removing it takes effect at once. It is added to `permission_types` when the server starts.

## The window

The editor uses the shared workbench described in [Tools Overview](#/tools/overview/the-editor-workbench). Pick a part at the top of the side pane: the list below it, the search field and **New** are of that part. **In plain words** beside the open record says what it does in the game. Opening another record, or another part, asks first when there are unsaved changes.

A profession has tabs: **General**, **Ranks and skill**, and one for each of its activities with what belongs to it. Opening a recipe, a rule set or an area there shows it in place of the profession, and **Back to ...** returns to the tab it was opened from. Searching the professions also finds a profession by what is inside it.

**No profession**, at the end of the list, holds what asks for none: recipes anyone can make, rule sets anyone can use, and activities no profession has yet.

## How it fits together

| Piece | What it says | Example |
| --- | --- | --- |
| **Profession** | What a player learns: its ranks and how its skill rises | Mining |
| **Activity** | How it is done and where: the tool, the steps, the cast bar, the animation | Swing a pickaxe for 3 seconds |
| **Rule set** | What one kind of spot asks for and gives | Copper: 0 skill, gives 1 to 3 Copper Ore |
| **Area** | Where in the world it is: a circle on a map, by one rule set | Copper, in the caves |
| **Object** | One thing on an exact spot of a map, by one rule set | The old statue in the square |
| **Marked tile** | Where on the maps' tiles it is, marked in the [Map Editor](#/tools/map-editor/activities-tab) | Every deep water tile |
| **Recipe** | What is made at a station, or anywhere | Iron Bar, at the Forge |

A profession can have several activities, and an activity can be shared by several professions. There are three to begin with: **Gathering**, **Crafting** and **Fishing**. They are activities like any other: change them, copy them, or give them to any profession.

An activity is done in one of five places, and that decides what belongs to it:

| Where it is done | What a player clicks | What belongs to it |
| --- | --- | --- |
| **In the world** | A node standing in an area, or an object | Rule sets, areas and objects |
| **On tiles** | A tile marked in the map editor | Rule sets, the tiles and zones that go by them |
| **On dead creatures** | The body of a creature that was killed | Rule sets, each with its creatures |
| **At stations** | A recipe at a station, or in the professions window | Recipes |
| **Anywhere** | A button in the professions window | Rule sets: the usual one, and those of zones |

### Making Mining from start to end

1. In the [Item Editor](#/tools/item-editor), make a Pickaxe players can equip as a weapon, and Copper Ore.
2. In **Professions**, pick **New profession**, call it Mining and save.
3. Pick **+ Activity** on its tabs, and **Copy** beside Gathering. Mining now has an activity of its own.
4. Pick **Change how it plays**. Call it Mine ore, set the verb to "mine" and **Tool** to **In hand**. In its step, set the cast bar's text to "Mining", the time to 3 seconds and pick an animation. Save, then pick **Back to Mining**.
5. Pick **New rule set** and call it Copper. Add Pickaxe under **Tools**, pick Copper Ore under **Gives**, and set the experience if there is to be any. Save, and go back.
6. Stand where the ore should be in the game and pick **Add area**. It is put where you stand. Set how many stand there at once and how soon they grow back, look at the **Preview**, and save.
7. In the [NPC Editor](#/tools/npc-editor), set an NPC to teach Mining, so players can learn it.

### Panning for gold, on river tiles

1. In the Item Editor, make a Gold Pan players can equip as a weapon, and Gold Dust.
2. Make a profession called Prospecting, pick **+ Activity** on it, and **Start** beside **Blank**.
3. Pick **Change how it plays**. Call it Pan for gold, set the verb to "pan", **Where it is done** to **On tiles**, **Reach** to 64 px and **Tool** to **In hand**. In its step, set the cast bar's text to "Panning", the time to 4 seconds, pick an animation and save.
4. Back on Prospecting, pick **New rule set** and call it River. Add Gold Pan under **Tools**. Under **Gives**, add Gold Dust, 1 to 2 of them. Under **Failing**, set 40 % at the required skill and none from 75. Save.
5. Open the [Map Editor](#/tools/map-editor/activities-tab) and its **Activities** tab. Pick Pan for gold and River, pick the river tiles of the tileset, and **Apply**.

A player with a Gold Pan in hand now clicks the river to pan, on every map that draws those tiles. For a richer river on one map, make a second rule set, draw a zone around it and pick that rule set for the zone.

### A second way to craft

1. On Blacksmithing, pick **+ Activity** and **Copy** beside Crafting.
2. Call it Temper, and add a second cast bar after the first: "Cooling", 2 seconds. Save.
3. On a recipe of Blacksmithing, pick Temper under **Activity**. That recipe now takes both bars, and the others stay as they were.

### Skinning, on dead beasts

1. In the [Item Editor](#/tools/item-editor), make a Skinning Knife and a Light Hide.
2. In **Professions**, pick **New profession**, call it Skinning and save.
3. Pick **+ Activity** on its tabs, and **Start** beside **Blank**.
4. Pick **Change how it plays**. Call it Skin beasts, set the verb to "skin", **Where it is done** to **On dead creatures** and **Tool** to **In the bags**. Under **Dead creatures**, keep **Only once its loot is taken** on, and set how long a body stays for it. In its step, set the cast bar's text to "Skinning", the time to 2 seconds and pick an animation. Save, then pick **Back to Skinning**.
5. Pick **New rule set** and call it Light hides. Under **Creatures**, pick **Add type**, then Beast, levels 1 to 10. Set **More skill for each level** to 3: the page says what that comes to, for example "A level 10 beast needs 27 Skinning."
6. Add Skinning Knife under **Tools** and Light Hide, 1 to 2 of them, under **Gives**. Save.
7. In the [NPC Editor](#/tools/npc-editor), set an NPC to teach Skinning, so players can learn it.

A player who kills a wolf and takes its loot now sees "Skin" over the body. They click it, or press E beside it, and have a hide in the bags 2 seconds later. For a bear with a hide of its own, make a second rule set and pick the bear under **Add creature**: a creature picked by name comes before its type.

### A statue to study

1. Make an activity in the world called Study, with the verb "study". Under **What comes of it**, set the seconds until the next try to 3600 for a success.
2. Make a rule set for it with no item under **Gives** and 100 under **Experience**.
3. Stand where the statue should be and pick **Add object**. Pick the item it looks like, turn **Stays after use** on and save.

Every player can study the statue once an hour, and it never goes away.

### A cut that takes skill

On Skin beasts, pick **Add timing bar** under its steps. Set the hits needed, the misses allowed and how wide the zone is, and try the bar on the page itself. A player now has to press while the marker is in the zone: enough hits and they have the hide, one miss too many and the try has failed.

### Meditation, done anywhere

1. Make an activity with **Where it is done** set to **Anywhere**. Call it Meditation and set a wait for a success.
2. Make a rule set for it called Calm, and save.
3. On the activity's page, pick Calm as the **Usual rule set** and save.

The professions window now has a button for it. For a temple where it gives more, make a second rule set, draw a zone around the temple in the [zone map](#/tools/map-editor/zone-map) and pick that rule set for it. With no usual rule set, it can be done in such zones only.

A save is sent to every other open profession editor. Players get new names, colors and requirements the next time the server sends them their professions: when they log in, gain skill or open the professions window.

## Professions

Nothing about a profession is fixed: its name, its ranks, how far each raises the skill and how skill is gained are all yours to set.

| Field | What it is |
| --- | --- |
| **Name** | Unique, 64 characters at most. |
| **Icon** | From the asset server's icons. |
| **Description** | Shown to players in the professions window. 500 characters at most. |
| **Kind** | **Primary** professions count toward how many a player can have: the **Primary professions** game setting (`professionPrimaryMax`, 2 unless changed). **Secondary** ones do not. |
| **Skill it starts with** | What a player has on learning it, up to what its first rank reaches. |

The professions window lists the player's professions on the left, with how many more primary ones can be learned. The one picked is shown on the right: its rank, its skill as a bar, the level and skill its next rank requires, and the recipes known for it.

A player can give up a profession in the professions window, which asks first. Its skill, its ranks and the recipes learned for it are lost.

### Ranks

Each rank is trained from a trainer. Training the first one is learning the profession.

| Field | What it is |
| --- | --- |
| **Name** | For example Apprentice. |
| **Raises the most skill by** | How much further the skill can go with this rank. |
| **Skill needed** | The skill a player must have to train it. The first rank needs none. |
| **Character level needed** | The level a player must have to train it. |
| **What trainers ask for it** | Coins. |

The most skill a player can have is the sum of what their ranks raise it by. Skill stops there until the next rank is trained. Ranks can be added, moved up and down, and removed, up to 50 of them. A new profession is filled in with Apprentice, Journeyman, Expert and Artisan, 75 skill each: a starting point, not a rule.

Lowering the ranks of a profession takes no skill from anyone. A player over their limit keeps what they have and gains no more. When a recipe now needs more skill than the profession reaches, the save says so.

### Skill gain

Each time something is made, or an activity succeeds by a rule set with a profession, the server rolls for skill. The chance depends on how far the player's skill is past the skill the recipe or rule set needs. Players see it as the color of the recipe.

| Color | Filled in with: begins past the needed skill | Chance | Points |
| --- | --- | --- | --- |
| Orange | 0 | 100 % | 1 |
| Yellow | 20 | 75 % | 1 |
| Green | 30 | 25 % | 1 |
| Gray | 40 | 0 % | 0 |

All of it can be changed per profession, and a recipe or a [rule set](#/tools/profession-editor/rule-sets) can have skill gain of its own instead.

### Its activities

**+ Activity** gives the profession another thing to do:

| Choice | What happens |
| --- | --- |
| **Use** one there is | The activity is shared. A change to it is for every profession that has it. |
| **Copy** one | The profession gets an activity of its own that plays the same until you change it. |
| **Gathering**, **Fishing** or **Crafting, as it was at first** | A new activity that plays as that one did before any change. |
| **Blank** | One step, and nothing else asked for. |

A new profession has to be saved first. **Change how it plays** opens the activity. When other professions have it too, the editor asks whether to change it for everyone or to make a copy for this one. With a copy, this profession's rule sets and recipes move to it, with their areas, tiles and zones, and the others stay as they are.

**Remove** takes the activity out of the profession. It is refused while the profession still has rule sets or recipes under it. The activity itself stays.

**General** also names the NPCs that train the profession, and how many characters have it.

A profession that a recipe, a trainer or a rule set uses cannot be deleted. The message names them, for example "Blacksmithing is used by the recipes Iron Bar and Nails and the trainer Thorn.". Deleting one that nothing uses takes its skill and ranks from every player who has it: the question before it says how many that is.

## Recipes

| Field | What it is |
| --- | --- |
| **Name** | Unique, 64 characters at most. |
| **Made at** | A station, or **Anywhere**: then it is made from the professions window. |
| **Time to craft one** | 0 to 60 seconds. A new recipe takes 2. At 0 it is made at once, with no cast bar. |
| **Profession** | The profession it belongs to, or none. |
| **Activity** | How it is made: one of the profession's activities at stations. Only shown when it has more than one. Without a profession it is made as Crafting. |
| **Required skill** | The skill needed to learn it and to make it. |
| **Learned by** | How a player comes to know it, see below. |
| **Item** and **How many** | What one craft gives: 1 to 999. |
| **Vendors buy it** | Saved on the item itself. Off: vendors refuse it with "The vendor does not want ...", whatever its sell price. |
| **Binding** | Saved on the item itself: **Does not bind**, **Soulbound**, or **Binds when equipped**. |
| **Materials** | 1 to 8 items, each 1 to 999. An item can be named once. They are used up. |
| **Tools** | Up to 4 items the player must have, in the bags or worn. They are not used up. |
| **Experience** | What each craft gives the character, 0 to 1000000. With **None once it is gray** on, it stops when the recipe is gray to the player. |
| **Skill gain** | The profession's, or its own. |

**Vendors buy it** and **Binding** are also in the [Item Editor](#/tools/item-editor). When you pick the item a recipe makes, both show what that item has now.

### Learned by

| Choice | Who knows the recipe | Needs a profession |
| --- | --- | --- |
| **Everyone knows it** | Every player | Only without one |
| **Skill level** | Every player with the profession and the required skill, with nothing to do for it | Yes |
| **Trainer** | Players who bought it from a trainer of its profession, for what trainers ask for it | Yes |
| **Recipe item** | Players who used the item that teaches it | No |

With **Recipe item** and no item picked, saving makes a consumable named "Recipe: {name}" that teaches it, unless an item already does.

Using a recipe item uses one up and teaches its recipe, both in one transaction. It has no cooldown and does not need missing health. When the recipe has a profession, the tooltip of the item says "Requires Blacksmithing (50)", in red for a player who does not have that. Such a player, and one who already knows the recipe, is told why and keeps the item. A recipe item whose recipe was deleted says "That recipe no longer exists." and is kept.

Deleting a recipe makes every player who learned it forget it. Its recipe items are left where they are.

:::note Recipes made before professions
They keep their materials, their station and the players who learned them. One that had to be learned is now **Recipe item**, any other **Everyone knows it**, and both are made at once as before.
:::

### Making something

Each recipe lists its materials with how many the player holds of how many it needs, its tools, a count from 1 to 100, and **Make**. A craft plays the steps of its [activity](#/tools/profession-editor/steps): with Crafting as it is at first, one cast bar for the recipe's time. A recipe that takes 0 seconds skips a bar that is as long as the recipe says. What the activity uses up is taken with the materials. A count makes one after another and shows how far it is, for example "2 of 5", with a **Stop** button.

Each craft is one transaction: the materials go, the item comes and the skill rises, or none of it happens. Moving (unless the step allows it), dying, a stun, damage that breaks a cast, or leaving the station's reach ends it. What was made by then is kept. Reach, skill, tools, materials and room in the bags are checked when a craft begins and again when it ends.

## Stations

The kinds of station there are.

| Field | What it is |
| --- | --- |
| **Name** | Unique, 64 characters at most. |
| **Sprite** | From the asset server's sprites. With none, the icon named after the station is drawn if there is one, else a dark square with the first letter of its name. |
| **Height in the game** | 16 to 256 px. The width follows the picture, and so does the area players click. |

A new server has none: make the ones your game needs. Servers that were set up with the six from before (Forge, Anvil, Workbench, Alchemy Table, Loom and Cooking Fire) keep them as ordinary stations, to change or delete.

A station's id is made from its first name and never changes, so renaming one breaks nothing. A station that a recipe or a map uses cannot be deleted: "Forge is used by the recipe Iron Bar and on the map main.".

## Placement

Places stations on the map you are on. While it is open, the game draws the stations as the editor has them, each in a frame, the picked one in gold. Changes show at once, before they are saved.

| Control | What it does |
| --- | --- |
| **New placed station** | Puts a station beside you. Pick its **Kind** after. |
| Pin (on a station) | Brings that station beside you. |
| Bin (on a station) | Removes that station. |
| **Save** | Saves the map's stations as they are listed. |

Each station has its **Kind** and its **X** and **Y** in px from the map's top left: the middle of its foot. A player crafts within reach of a station of the recipe's kind: the **Crafting station reach** game setting (`craftStationRange`, 120 px unless changed). Saving sends every player on the map its stations as they now stand.

## Activities

How something is done. The list shows which professions have each one, and **New activity** makes one that no profession has yet.

Every activity can be changed, the three there are at first too. **Reset to default** puts one of those back to how it was at first. Its name and what belongs to it stay, so it is refused when it would move the activity away from rule sets, areas, tiles or recipes it has.

| Field | What it is |
| --- | --- |
| **Name** | Unique, 64 characters at most. Only seen here. |
| **Verb** | Put into what players are told: "You are too far away to mine that." |
| **Where it is done** | **In the world**, **On tiles**, **On dead creatures**, **At stations** or **Anywhere**. It can be changed until something belongs to it: then the field says what, for example "2 rule sets, 4 tiles". Changing it takes out the steps and settings that do not work there, and says so. |
| **Reach** | How far away the player may stand, 1 to 4096 px. At stations the **Crafting station reach** game setting counts, and anywhere there is none. |
| **Usual rule set** | Only anywhere: the rule set it goes by where no zone has one for it. With none, it can only be done in zones that have one. |
| **Character level needed** | 0: any. |
| **Tool** | **None**, **In hand** (worn as a weapon) or **In the bags** (anywhere in them, or worn). Which tools will do is picked in each rule set. Not at stations: there the recipe names them. |
| **Not while in combat** | On: a try is refused in combat. |

An activity that a profession, a rule set, a recipe or a marked tile uses cannot be deleted.

### Dead creatures

Only for an activity on dead creatures. Which creatures is in its [rule sets](#/tools/profession-editor/creatures).

| Field | What it is |
| --- | --- |
| **Who may** | **Anyone**, or **Those who killed it**: the player, or the party members with a share in the kill. |
| **A body stays for it at least** | 0 to 3600 seconds, 60 at first. Counted from when its loot is taken, or from its death when it had none. In dungeons it counts again for each player once their own loot is taken. |
| **Only once its loot is taken** | On: nobody can do it while there is loot on the body. In dungeons, where everyone has loot of their own, only the player's own counts. |
| **The body is gone after a success** | On: the body goes once nothing else is left to do on it, and its loot is taken. Off: it stays its time, for what else can be done on it. Each activity is done once on a body either way. |

When two players work on the same body, the first to finish gets it and the other is told so.

### Spots on tiles

Only for an activity on tiles. Which tiles is marked in the [Map Editor](#/tools/map-editor/activities-tab).

| Field | What it is |
| --- | --- |
| **A used spot stays bare for** | 0 to 86400 seconds, 0 at first. How long a player has to wait before the same spot gives something again. 0: it is never used up, as with water. |
| **With all within** | 0 to 4096 px around the tile that was used. Everything marked for the same activity there is bare with it, so that something drawn with several tiles is used up whole. 0: only that tile. |

A spot is bare only for the player who used it, and only when the try gave something. Others can still use it. The map does not change: a player who tries is told that nothing is left. The server remembers spots by the player's name until it restarts, also over a new login.

### Steps

What the player goes through, 1 to 8 of them, one after the other. There are three kinds: a **cast bar**, a **timing bar**, and on tiles a **line and reel**. This is the cast bar:

| Field | What it is |
| --- | --- |
| **What the cast bar says** | 200 characters at most. At stations, `{recipe}` is what is made. |
| **As long as the recipe says** | At stations only. On: the bar takes the recipe's **Time to craft one**. |
| **How long it takes** | Above 0 and at most 600 seconds. |
| **Animation** | One of the character's animations, or **None**: the player just stands there. It is shown beside the field, turning through the four directions. |
| **Moving breaks it off** | Off: the player may walk during the step. |
| **The player turns to it** | On: the player faces what they work on. Not shown for what is done anywhere. |

Dying, a stun or damage that breaks a cast ends the try. What it asks for, the reach and room in the bags are checked when it begins and again when it ends. A try goes by the activity and the rule set it began with, also when you save a change during it.

### Timing bar

A marker runs back and forth over a bar, and the player presses E, or clicks or taps the bar, while it is in the colored zone. The zone moves after each press. The player stands still for it: moving, dying, a stun or damage that breaks a cast ends the try.

| Field | What it is | At first |
| --- | --- | --- |
| **What the bar says** | 200 characters at most. | Steady |
| **Hits needed** | 1 to 20. | 3 |
| **Misses allowed** | 0 to 20. One more, and the try has failed. | 1 |
| **Width of the zone** | 1 to 100 % of the bar. | 20 % |
| **The marker crosses in** | From one end to the other. | 1.2 seconds |
| **Time for each press** | With nothing pressed by then, it is a miss. | 10 seconds |
| **Animation**, **The player turns to it** | As for a cast bar. | Casting, on |

The bar on the page can be tried with the mouse, Space or Enter. In the game the server picks the zones and judges each press. How late a press may arrive over a slow connection is the **Timing bar: slowest connection** game setting (`timingBarLagMs`).

It can be a step of any activity, a station's too: then a craft can fail. A failed craft takes nothing from the bags, and a count stops at it.

### Line and reel

A line is cast to the tile, something bites, and the player reels it in by holding the mouse button, or a finger, down. Only an activity on tiles can have this step, once. Cast bars can come before and after it. Damage, a stun, dying and leaving the map take the line in.

| Field | What it is | Fishing at first |
| --- | --- | --- |
| **A bite comes after**, **And at the latest after** | Something bites at a random time between the two. | 3 to 10 seconds |
| **Time to react** | How long the player has to begin reeling in. Too late, and it gets away: the line stays out and the wait begins again. | 5 seconds |
| **How far the player may walk** | From where they cast. Further than that takes the line in. | 64 px |
| **Reeling in takes at least** | The shortest a reel can be. | 1 second |
| **It gets away after** | How long the player has to bring it to the shore. After that the try has failed. | 60 seconds |
| **Animation**, **The player turns to it** | As for a cast bar. | Casting, on |

With the **Cast** animation the line hangs from the staff the player holds. With any other it starts above the player's head.

### Animations to pick from

The list is read from the asset server: every animation of the character's body sheet but standing, walking and riding. A pair named `mine_idle` and `mine_walk` is listed once, as **Mine**, and the right one is drawn while the player stands or walks. An animation with a name of its own, such as `chop`, is drawn for both.

To add one, draw its frames into the body sheet, describe them in the sheet's metadata with the [Animator](#/tools/animator), and do the same for the head sheet. The list is kept for 5 minutes, so a new one can take that long to show. Armor has sheets of its own: a piece without frames for the animation is drawn casting, so players are never shown with parts missing.

### Used up, and what comes of it

**Used up** is what every try takes from the bags, also one that fails: up to 8 items. At stations it is taken with the materials, when a craft succeeds.

**What comes of it** has a message for success and one for failure, and, when the activity asks for a tool, how often the tool breaks with each. A tool that breaks is taken from the bags, or off the player. At stations no tool breaks, and there is only a failure with a timing bar.

**Seconds until the next try** makes the player wait after a success, after a failure, or both, up to 7 days. The wait is for that activity alone, whatever rule set the try went by. Until it is over players are told "You can skin again in 45 seconds.", and what is done anywhere shows the time on its button. Logging in again or walking to another server of the region does not end it. A restart of the server does.

### What players are told

Every text players see when a try is refused or goes wrong can be changed. These are put in: `{verb}`, `{profession}`, `{skill}`, `{tool}`, `{item}`, `{level}` and `{time}` (what is left of a wait), and at stations `{station}`. The list has only the texts that can come up: where the activity is done and its steps decide. A text left empty goes back to what it said at first.

## Rule sets

What one kind of spot asks for and gives. Copper and iron are two rule sets of one way of mining.

| Field | What it is |
| --- | --- |
| **Name** | Unique within its activity, 64 characters at most. Only seen here. |
| **Profession** | The one a player needs, or **None: anyone can**. |
| **Activity** | One of that profession, any but those at stations. It cannot be changed while areas, tiles or zones go by the rule set. |
| **Required skill** | Only with a profession. On dead creatures, what one of level 1 needs. |
| **Tools** | Up to 12. Any one of them will do. With none picked, nobody can do it yet, except on tiles: there it still works for a zone, with the tools of the tile. Only shown when the activity asks for a tool. |
| **Gives** | Up to 12 items, each with the least and the most it gives, a chance, and the skill it takes to get it. With none, it can still give skill and experience. |
| **How they are picked** | **One of them**: the chances count against each other. **Each on its own**: a try can give all of them, or nothing. |
| **Failing** | How often a try fails at the required skill. It falls evenly to none at the skill you set. A try that failed leaves a node standing. |
| **Experience** | What a success gives the character, 0 to 1000000. With **None once it is gray** on, it stops when the rule set is gray to the player. |
| **Skill gain** | The profession's, or its own. |

Each success rolls once for skill, however many items it gives. The items, the skill and the experience are written together, or none of them is.

A rule set for tiles says how many tiles and which zones go by it. They are picked in the map editor: tiles in the [Activities tab](#/tools/map-editor/activities-tab), zones in the [zone map](#/tools/map-editor/zone-map).

A rule set that an area, an object, a tile or a zone uses cannot be deleted, nor the usual one of an activity done anywhere. The message names them, and the dialog before deleting already says when it is a usual one.

### Creatures

Only for an activity on dead creatures. A rule set with no creature is never used.

| Field | What it is |
| --- | --- |
| **Type**, **Lowest level**, **Highest level** | Up to 16. Creatures of a type, as the [Creature Editor](#/tools/creature-editor) has it, between the two levels. The types to pick from are those the creatures have. |
| **Creature** | Up to 64, picked by name, at any level. |
| **More skill for each level** | 0 to 1000, and fractions such as 2.5. Each level past the first adds that much to the required skill, and to the skill from which none fails. |

For a body, a rule set that names the creature comes before one for its type. When two fit alike, the older one is used, and the editor says so on both pages. It also says when a creature's level asks for more skill than the profession reaches.

### Which rule set a tile goes by

Decided where the player clicked:

1. **The rule set of the zone**, when the tile is marked with **Zones can override**. The smallest zone there with a rule set for that activity counts. One that names no tools takes the tools of the tile's own rule set.
2. **The tile's own rule set.**

A tile marked **Only in zones** has none of its own: outside such a zone players are told "You can't pan there yet.".

### Which rule set one done anywhere goes by

The rule set of the smallest zone the player stands in that has one for it, else the **Usual rule set** of the activity. With neither, players are told "You can't meditate there yet.".

## Areas and objects

An area is a circle on a map where an activity can be done. Nodes stand in it, drawn with the picture of an item. They are put on random walkable tiles, never close enough for their pictures to overlap. Each layer of the map has its own, so players on other layers do not compete for them.

An **object** is one node on an exact spot, such as a statue or a lever. It stands where you put it, also where nobody can walk or beside another one.

Both are listed for every map, and a new one is put where you stand.

| Field | What it does |
| --- | --- |
| **Rule set** | Who can do it, how, and what it gives. |
| **Shown as** | The item whose icon and name stand in the world. It does not have to be what the rule set gives. |
| **Size** | How big a node is drawn, 8 to 128 px: the longest side of its picture, the other side in proportion. |
| **What it is** | An area or an object. |
| **X**, **Y** | The middle, in px from the map's top left. **Use my position** puts it where you stand. |
| **Radius** | Of an area's circle, 32 to 4096 px. |
| **Nodes at once** | Only for an area: how many stand at once on each layer, 1 to 200. |
| **Stays after use** | On: a node never goes away, and everyone can use it over and over. Set a wait on the activity, or it can be used without end: the editor says so. |
| **Shortest regrow**, **Longest regrow** | Not shown for what stays. A node that was used comes back after a random time between the two, in seconds, on a random free tile in the circle. An object comes back on its own spot. |
| **On** | One that is off spawns nothing. |

Saving an area whose settings changed takes its nodes away and fills it again with the new settings. An area saved unchanged keeps its nodes. Deleting an area takes its nodes away.

### Preview

Preview draws, for you only, the circle and the nodes where they would stand with the settings as typed, half transparent. It works on the map you are on. The spots are placed by the server on the map's collision data, as real nodes are. When fewer nodes fit than you asked for, the editor says how many. The preview redraws 250 ms after a change, and only for values that pass the checks. It goes away on Hide preview, on Save, when you open another record, or go to another map, and when the editor closes.

### In the game

Players click or tap a node, or press E beside one. Nodes are drawn for everyone, also for those who lack what they ask for: they are told when they try. When several players finish the same node within 50 ms of each other, one of them is picked at random and the others are told they were too late.

:::note Areas made before rule sets
Each was given a rule set of the Gathering activity that says what the area said: the same item and amounts, profession, skill and skill gain. Areas that said the same share one. They play as they did before.
:::

## On dead creatures, in the game

A body that something can be done on says so over it, for example "Skin", with the key to press. The player clicks or taps it, or presses E beside it. Loot comes first: the same click opens the loot while there is some for the player. With a gathering node in reach as well, E uses whichever of the two is nearer, and only its hint is shown. When more than one activity can be done on a body, the menu described below asks which.

Everything is checked when a try begins and again when it ends. A body does not go away while someone is at it, and a second press while a try begins does nothing. On a server cluster, a body across the border works the same.

## Anywhere, in the game

An activity done anywhere has a button on its profession's page in the professions window (`J`). One that no profession has is under **Other**. The button shows how long a player still has to wait.

## On tiles, in the game

Players click or tap a marked tile within the activity's reach. They are told what is missing, or the steps begin. When a tile is marked for several activities, the tool decides: the one whose tool the player has, and whose profession, skill and level they meet, is done. When more than one is left, a small menu asks which.

A spot that gave something can be bare for that player for a while: see [Spots on tiles](#/tools/profession-editor/spots-on-tiles).

What a try gives is settled when it begins, and written when its steps are done. On a line, it is settled again after each bite that got away. There has to be room in the bags for it both times.

:::note Fishing before activities
The server moves what was there over once, when it starts. Each fishing ground is now a rule set of Fishing with the same profession, skill, catches and chance to get away. Tiles with catches of their own were given a rule set that says the same, shared by tiles that said the same, and **Zones can override**. Tiles with a ground have its rule set and keep it in every zone. Zones keep the ground they had, now as its rule set. Fishing plays as it did.
:::

## Equipment and binding

Worn equipment does not stack: each copy is its own row of the bags, so one copy can be bound while another is not. A soulbound item, or a copy that is bound, cannot be traded, mailed or listed at the auction house. Putting on an unbound copy of an item that binds when equipped asks first, "Equipping this will bind it to you.", and binds that copy only. Tooltips say "Soulbound" or "Binds when equipped".

## Rules

Professions:

| Rule | Message |
| --- | --- |
| A profession has a name no other has | "A profession needs a name." or "Another profession is called ..." |
| It has 1 to 50 ranks, each with a name | "A profession needs at least one rank.", "A profession has at most 50 ranks." or "Rank 2 needs a name." |
| A rank raises the skill | "... must raise the skill by 1 to 100000." |
| A rank can be reached | "Expert needs 200 skill, but the ranks before it only reach 150." |
| A rank needs a level | "... needs a character level of 1 to 10000." |
| The skill it starts with fits its first rank | "The skill it starts with is 0 to 75, what its first rank reaches." |
| Chances are 0 to 100, points 0 to 1000 | "The chance of yellow is 0 to 100." or "The points of yellow are 0 to 1000." |
| Colors begin in order | "Colors must begin in order." |

Recipes:

| Rule | Message |
| --- | --- |
| A recipe has a name no other has | "A recipe needs a name." or "Another recipe is called ..." |
| 1 to 8 materials, each 1 to 999 | "A recipe needs 1 to 8 materials." or "Each material is 1 to 999." |
| A recipe makes 1 to 999 | "A recipe makes 1 to 999." |
| Items exist | "There is no item named ..." |
| A material or tool is named once | "... is in the recipe twice." |
| At most 4 tools | "A recipe needs at most 4 tools." |
| The craft time is 0 to 60 seconds | "A craft takes 0 to 60 seconds." |
| The skill can be reached | "Blacksmithing only reaches 300 skill." |
| Skill level, Trainer and Anywhere need a profession | "A recipe known at a skill level needs a profession.", "A recipe learned from a trainer needs a profession." or "A recipe made anywhere needs a profession." |
| Everyone knows it needs no profession | "Everyone knows it only works without a profession." |
| The recipe item is a consumable, not the home item | "The recipe item must be a consumable." |

Placement:

| Rule | Message |
| --- | --- |
| X and Y are whole numbers from 0 to 1000000 | "X and Y must be whole numbers from 0 to 1000000." |
| Two stations cannot stand on the same spot | "Another station stands on the same spot." |

Activities, rule sets and areas show what is wrong under each field.

## What players are told

| When | Message |
| --- | --- |
| Made | Nothing: what is made is shown in the loot list. Write a success message in the activity to say something too |
| Skill gained | "Your skill in Blacksmithing is now 51." |
| Too far from a station of that kind | "You are too far from a Forge." |
| No profession, or not enough skill | "You need Blacksmithing for that." or "You need 50 Blacksmithing for that." |
| A material short (a worn copy never counts) | "You do not have enough ..." |
| A tool missing | "You need ... to make that." |
| The bags have no room for what it makes | "Your bags are full." |
| A recipe not learned | "You do not know that recipe." |
| Dead, or trading | "You cannot craft while dead." or "You cannot craft while trading." |

These are the texts of Crafting as it is at first. An activity has [texts of its own](#/tools/profession-editor/what-players-are-told).

Plugins can listen for `onActivityCompleted`, `onGatherCompleted`, `onItemCrafted`, `onProfessionLearned`, `onProfessionSkillUp` and `onProfessionDropped`: see [Listener Events](#/engine/listener-events). Trainers are set on the NPC: see the [NPC Editor](#/tools/npc-editor).

## Tables

| Table | What it holds |
| --- | --- |
| `crafting_recipes` | `id`, `name`, `station` (empty: anywhere), `materials` (JSON: `[{"item", "quantity"}]`), `result_item`, `result_quantity`, `profession_id`, `required_skill`, `learned_by` (`known`, `skill`, `trainer` or `item`), `train_cost` (copper), `colors` (JSON, null for the profession's), `tools` (JSON: item names), `craft_ms`, `xp`, `xp_gray`, `activity_id` (how it is made), `updated_at`, `updated_by`. `learned` is no longer read |
| `crafting_known` | The recipes each character learned: `character_id`, `recipe_id` |
| `crafting_stations` | The kinds of station: `id`, `label`, `sprite`, `size` (px), `updated_at`, `updated_by` |
| `crafting_station_spots` | Where stations stand, one row per map: `map`, `spots` (JSON: `[{"x", "y", "station"}]`) |
| `professions` | `id`, `name`, `icon`, `description`, `kind` (`primary` or `secondary`), `start_skill`, `ranks` (JSON: `[{"name", "raise", "skill", "level", "cost"}]`), `gains` (JSON: `{"orange": {"after", "chance", "points"}, ...}`), `activities` (JSON: the ids of its activities, in order), `updated_at`, `updated_by` |
| `activities` | `id`, `name`, `builtin` (`gathering`, `fishing`, `crafting` or null), `definition` (JSON: everything else of it), `updated_at`, `updated_by` |
| `activity_rules` | The rule sets: `id`, `name`, `activity_id`, `profession_id` (null: anyone), `required_skill`, `tools` (JSON: item names), `gives` (JSON: `[{"item", "chance", "min", "max", "skill"}]`), `pick` (`one` or `each`), `fail_chance`, `fail_until`, `colors`, `xp`, `xp_gray`, `creatures` (JSON: `{"types": [{"type", "from", "to"}], "named": [creature ids]}`), `skill_per_level`, `updated_at`, `updated_by` |
| `gathering_areas` | `id`, `map`, `x`, `y`, `radius` (0: an object), `size`, `item` (what it is shown as), `rule_id`, `max_nodes`, `respawn_min_s`, `respawn_max_s`, `enabled`, `stays` (1: after use). Its amounts, profession, skill and colors are no longer read |
| `character_professions` | `character_id`, `profession_id`, `skill`, `ranks_trained` |
| `activity_tiles` | The tiles marked for activities: `tileset` (its picture's name), `tile_id`, `activity_id`, `rule_id` (null: only in zones), `zones` (1: zones can override) |

All are made at server start when missing, and new columns are added to the ones there. `fishing_grounds` and `fishing_tiles`, from before, are read once to carry them over and then left as they are. `npcs` has `trainer_profession` and `trainer_ranks`, the `items` table has `binding`, `sellable` and `teaches_recipe`, and the `inventory` table has `bound`.

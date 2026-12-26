---
title: Class Editor
description: Create, edit and delete character classes: the stats and items a new character starts with, the spells it learns at each level, and its subclasses with their talent trees.
order: 45
---

The class editor manages the rows of the `classes` table. A class is what a player picks on the character page when they make their character: its name and description, the stats a new character of it starts with, the spells it learns, each at a level, the items it starts with, and the subclasses it can become.

## Characters and classes

Each account has one character, named as the account is. Its class is kept in `accounts.class_id`.

| `class_id` | Meaning |
| --- | --- |
| `NULL` | No character yet |
| The id of a class | A character of that class |
| `0`, or the id of a deleted class | A character without a class (benchmark clients, or a class deleted later) |

While at least one class exists, an account without a character makes one before it plays:

1. After realm selection, the player goes to the character page at `/character` instead of the game. The page fills the screen, and behind it the view drifts slowly over the world's starting area: the realm's default map round its spawn, tiles only, with no players or creatures. The realm page draws that picture ahead while the player picks a realm, and the browser keeps it until the map changes.
2. They pick a class and select **Create** followed by the class's name.
3. The game opens with the class's starter items in the inventory. Its level 1 spells are learned at that first login.

A game server also refuses a login without a character (packet `CHARACTER_REQUIRED`), which sends the client to the character page. With no class defined, accounts go straight into the game.

:::warning Making a character starts the account over
Accounts made before classes existed have no character either. Making one brings the account back to level 1 with the class's stats and starter items. Its other items, equipment, bags, spells, quests, gold and home are removed, and it starts at the world's starting point. Its friends, ignores, permissions, mounts and sound settings stay. The character page says so first, and asks the player to confirm it.
:::

Nothing is written while the account is in the game: the page refuses until the player has left it.

## Opening it

```text title="Chat command"
/cle
/classeditor
```

The editor opens in its own window at route `/class-editor`. Typing the command again closes it.

## Permission

| Needs | What happens without it |
| --- | --- |
| Admin role, `tools.class_editor`, `tools.*`, `server.admin` or `server.*` | "You don't have permission to use this command" |

The permission is read from the database on every packet, so granting or removing it takes effect at once.

## The window

The editor uses the shared workbench described in [Tools Overview](#/tools/overview/the-editor-workbench). The side pane lists every class with its health, stamina and number of spells and starter items. The open class is split over five tabs, **General**, **Stats**, **Spells**, **Starter items** and **Subclasses**, as the spell and item editors split theirs. Rest the pointer on a field to read what it is for. A tab with a field that needs fixing shows how many.

### General

| Field | Notes |
| --- | --- |
| Name | Up to 45 characters, unique without regard to case. Shown on the character page. It can be renamed later: characters refer to their class by its id. |
| Description | Up to 500 characters. Shown when a player picks the class. |
| Look: buff name | What the buff is called. Without one it has the name of the class. |
| Look: particles | Particles every character of the class shows all the time, for everyone near to see. Made in the [Particle Editor](#/tools/particle-editor), where **Position by facing** places them for each way the character faces. |
| Look: color of the body, strength of the color | The character is colored all over, from 0% (their own colors) to 100% (only the light and dark of them is left). Pick a lighter color than the one wanted: it is what white becomes. |
| Look: transparency | How much of what is behind the character shows through, from 0% to 90%. Their shadow fades with it. |
| Look: color of the edge, strength of the edge | Light along the edge of the character and a little around it. It shines at night. |
| Look: flames | Ragged smoke that rises off the lower body: its color, its strength, and two colors for the lit streaks in it |
| Look: eyes | The eyes burn in a color, with wisps that rise off them, and shine at night. The eyes are what is light and bluish or white in the picture of the head; a helmet that covers them hides it |

A look is a buff without a timer: it stands with the character's other buffs and cannot be removed. The character sheet shows it too. It changes only how the character looks, and its tooltip says so: what a subclass's passive does is told in the window where subclasses are picked. The game setting **Characters whose class look shows** limits how many are drawn near a player.

### Stats

What a new character of the class starts with at level 1. These are starting values only: levelling works as it does for every character, and characters already made keep their stats when the class is changed.

| Field | Range | Meaning |
| --- | --- | --- |
| Health | 1 to 100000 | Starting health and maximum health |
| Stamina | 0 to 100000 | Starting stamina and maximum stamina |
| Damage | 0 to 10000 | Added to every hit and every damaging spell |
| Healing | 0 to 10000 | Added to every healing spell. Damage adds nothing to heals. |
| Armor | 0 to 10000 | Taken away from the damage the character is dealt |
| Critical chance | 0 to 100 | Percent of hits that are critical |
| Critical damage | 0 to 1000 | Percent added to the damage of a critical hit |
| Avoidance | 0 to 100 | Percent of hits that miss the character |

### Spells

The spells the class learns, each at a level from 1 to 1000. Each spell is a short row with the spell, picked from the spell list with its icon, and the level it is learned at. **Add spell** adds a row with the next spell not yet in the list. A spell can be in the list once.

| When | What is learned |
| --- | --- |
| The character's first login | Every spell of level 1 |
| Reaching a level | The spells of that level, and any of lower levels it does not know |
| Every login | Spells of levels it already has that it does not know, such as a spell added to the class later |

A spell that has since been deleted in the [Spell Editor](#/tools/spell-editor) is passed over. Spells are made there first.

### Starter items

The items a new character of the class has in its inventory when it is made. Each item is a short row with the item, picked from the item list with its icon, and a quantity from 1 to 9999. **Add item** adds a row with the next item not yet in the list. An item can be in the list once.

Starter items are given only when a character is made on the character page. Characters already made keep the items they have when the list is changed. An item that has since been deleted in the [Item Editor](#/tools/item-editor) is passed over. Items are made there first.

### Subclasses

What a character of the class can pick to become once it reaches the game setting **Subclass level**. The tab lists the subclasses of the class. **Add subclass** starts a new one, **Open** opens one, and the bin deletes one after a confirmation. A new class is saved first, before it can have subclasses.

**Default subclass** names the one a character of the class has until its player activates one. A character that has none gets it at its first login, or at once if it is in the game, with its passive, resource and look, and its spells at their levels. It keeps that one when the default is changed later. The Specialization window still opens at the subclass level, and the first subclass the player activates in place of it is free. Without a default, a character is only its class until then.

An open subclass takes the place of the class in the window, with tabs of its own. **Back to** followed by the class's name returns to the class. **Duplicate** opens a copy as a new, unsaved subclass of the same class. A subclass is saved by itself, apart from its class.

| Tab | Field | Notes |
| --- | --- | --- |
| General | Name | Up to 45 characters, unique in its class. It can be renamed later: characters refer to it by its id. |
| General | Role | What it does in a group, in a word or two. Any text: roles already in use are offered as you type. Shown beside its name and in party frames. |
| General | Description | Up to 500 characters. Shown when a player picks the subclass. |
| General | Look | A name, particles, colors and a transparency as for a class, shown together with the look of the class. Where both have a color, that of the subclass is used, and the greater transparency. |
| Passive | Passive name, Passive text | What players read about the passive. Only words: the rules below are what it does. |
| Passive | Rules | What the passive does, up to 10. See below. |
| Resource | Has a resource | Off: the subclass has none |
| Spells | Spells | The spells it learns on top of those of the class, each at a level, as on the class's own Spells tab |

**Rules of the passive**

| Rule | What it does | Fields |
| --- | --- | --- |
| More damage to targets that are | Every spell deals more damage to a target in a state. Can be added once for each state. | State, Below health % (for Low on health), More damage % |
| More healing on targets that are | Every heal is increased on a target in a state. Can be added once for each state. | State, Below health % (for Low on health), Increased by % |
| Critical hits fill the resource | A critical hit gives more of the resource | Amount |
| Healed by damage over time | Heals the character by a share of the damage their damage over time deals | Share of the damage % |
| Increased healing on low health | Increases healing on a target that is low on health | Below health %, Increased by % |
| Chains lose less | Spells that jump from enemy to enemy lose less strength at each jump | Points taken off the loss |
| With damage over time | A stat of every target changes while the character's damage over time is on it | Stat, By %, From which spell, At least this many stacks or effects |
| While the resource is full | A stat or the walking speed changes while the character holds all of the resource they can | Stat, Change % |
| While a hurt enemy is near | A stat or the walking speed changes while an enemy low on health is near | Stat, Change %, Below health %, Radius |
| A stat changes for each | Damage dealt or taken, healing done or critical chance changes for each enemy with the character's damage over time, each enemy close by, each minion, each of the resource held, each strike gathered or each party member who carries the character's heal in need | Stat, For each, By %, At most |
| A stat changes at the right moment | A stat changes while something is so of the character: stunned or slowed, attacked, low on health, in an area of their own, or with one of their spells active | Stat, When, By % |
| When an enemy dies | The character gains resource, health or a stat, a cooldown is reset, or another spell lands when they kill an enemy or one dies near | What, Amount, Radius, Only during a spell |
| When an enemy dies under damage over time | What was left of it hits everyone near, moves to the nearest enemy, or another spell lands on enemies near | What, Which spell, Share %, Radius |
| When stunned or interrupted | Whoever stuns or interrupts the character gets a spell of theirs back | Which spell, Share % |

**Resource**

Something the subclass builds up with some spells and spends with others. It has a bar of its own on the player's screen.

| Field | Range | Notes |
| --- | --- | --- |
| Resource name | Up to 45 characters | Written on the bar |
| Most at once | 1 to 1000 | The bar is full at this many. What is gained past it is lost. |
| Bar color | A color | |
| One is lost every | 0 to 3600 seconds | Only outside combat. 0: none is ever lost. |

Spells fill it with the effect **Fill the resource** and use it up with **Spend the resource**. Both are added in the [Spell Editor](#/tools/spell-editor). It is empty at each login.

#### Talents

The talent tree of the subclass, which players see under it in the Specialization window. A class with no tree at all has its subclasses side by side there.

The tree is drawn as players see it, on a grid of 12 rows and 9 columns, and changed by hand:

| To | Do this |
|----|---------|
| Add a talent | Drag **Passive**, **Spell** or **Choice** onto the tree, or click an empty place |
| Move a talent | Drag it. On another talent, the two change places. |
| Join two talents | Pull the green knob under a talent to the other one. On an empty place it makes a new talent there. |
| Take a line away | Click it |
| Add a gate | Drag **Gate** onto the tree |
| Move or remove a gate | Drag it up or down, and use the cross on it to remove it |
| Change a talent | Click it. What it is stands beside the tree, in the box players read: click the picture, the name or the text to change them. |
| Remove or copy a talent | **Delete**, or **Ctrl+D** |
| Undo and redo | **Ctrl+Z** and **Ctrl+Y** |

The arrow keys move the picked talent, and Escape gives up a drag.

Lines lead from a higher row to a lower one. A talent with lines to it opens once any one of the talents above it is at its last rank. One without lines is open from the start.

**Add an effect** shows everything a talent can do as tiles, and a slider sets how strong it is. The text writes itself from the effects until you write your own. Clear it, and it follows the next change again.

**Try it** spends points in the tree as a player would. Nothing done there is saved.

| Part | Limits and meaning |
|------|--------------------|
| Gates | Up to 4. Everything from that row down opens once so many points are spent above it. |
| Ranks | 1 to 10. How many points finish the talent. |
| Or… | The talent becomes a pick between two. The player has one of them, and can change it like any other point. |
| Name | Up to 45 characters |
| Icon | Without one, the icon of the spell the talent teaches or is about |
| Text | Up to 500 characters. A number in curly brackets counts once for each rank: `{4}` reads 4, 8, 12. |
| Teaches | Up to 10 spells, each with a level. For a spell with ranks, list the higher ranks with their levels. |
| Does | Up to 10 effects. What the talent does. The value counts once for each rank. |

A talent can have every rule of a passive as an effect, and these:

| Effect | What it does |
|------|--------------|
| Change a stat | More or less of a stat, always: damage dealt or taken, healing done, health, stamina, armor, avoidance, cast time, critical chance or critical damage. For cast time and damage taken, less than 0 is better. |
| Increased damage and healing | Increases the damage and healing of one spell |
| Reduced cooldown | Reduces the cooldown of one spell |
| Reduced cast time | Reduces the cast time of one spell. 100% in all makes it instant. |
| Reduced cost | Reduces the cost of one spell |
| Increased duration | Increases the duration of what one spell leaves on a target or the ground |
| Increased range | Increases the range and the area of one spell |
| Increased effects | Increases what else one spell does: a slow, a drain, a changed stat, a push, a step or an echo |
| Better at the right moment | Increases the damage and healing of one spell, or reduces its cast time. On a target in a state, in one of the character's areas or at a distance, while the character is low on health, for each of your damage over time effects or spells on it, while you hold enough of the resource or for each you hold, for each cast in a row on the same target, or for each second you walked. |
| A number changes | One of the numbers of a spell's effects goes up or down: a count, a threshold, stacks or a duration in seconds |
| Stacks higher | The damage over time of one spell stacks higher. The damage of each stack can change with it. |
| Cast while walking | One spell can be cast while the character walks, always or only while another spell is active |
| Something follows | When one spell is cast, hits, crits, heals, ticks, runs out, interrupts, kills, hits or heals several at once, or what it gave the character is over, something else happens: another spell's cooldown is shorter or over, the next cast is stronger, faster or can be made while walking, another spell lands on the target, on enemies near, on the character or on the party, a stat of the character changes for a time, its heal over time moves to the party member hurt most, the character gains resource or health, or an active spell lasts longer. Set a chance to make it happen only sometimes. |
| Leaves damage over time | One spell that ends damage over time leaves it, always or only while another spell is active |
| Gives back more when struck | Increases what an attacker gets back of a spell, always or only while another spell is active |
| When badly hurt | A stat changes or the character is healed when one hit takes much of their health, or when it falls low |
| Only one linked | One enemy that is linked to the character alone takes more of the damage passed on |
| Links move on death | When a linked enemy dies, its link goes to the nearest enemy without one |
| Linked enemies hurt others less | Enemies linked to the character deal less damage to everyone but them |
| A heal also harms | A share of what a spell heals the character by is dealt to the enemies near |
| More casts before the cooldown | One spell can be cast more often before its cooldown starts |
| Also for the party | One helpful spell that is for its caster alone can be cast on party members, up to a distance |
| Cast again to end it | One spell that gathers strikes can be cast again to let them go early |
| Cast again to move it | While the area of one spell stays, casting the spell again moves the area |
| Also at an area | One spell also lands on everyone in the character's area of another. It can be another spell that they get. |
| Minions do something more | The minions of one spell also hit enemies near their target, make other minions near them attack faster, raise who they kill as another minion, or let a spell land around them at their end |
| While casting | Damage dealt or taken, or healing done, changes while the character casts one spell |
| With damage over time | A stat of a target changes while the character's damage over time is on it. The strongest counts. |
| Also: … | Adds an effect to one spell, such as a splash, a slow or a second hit. Pick a state to add it only on such targets. |

A rule about a spell counts for all of its ranks. It is saved under the first of them.

When a tree is saved, characters in the game have it at once. Points in a talent that is gone, or that the tree no longer allows, are free to spend again. A deleted spell leaves the trees that teach it or have rules about it.

The levels and the number of points are game settings: see **Talent level**, **Talent points per level** and **Price to change talents** in [Game Settings](#/tools/game-settings).

## Saving and deleting

| Action | Packet | Server behaviour |
| --- | --- | --- |
| Open | `CLASS_EDITOR_LIST` | Sends every class, the spells and items to pick from and the rules |
| Save | `CLASS_EDITOR_SAVE` | Checks the class, writes it, and answers with every class as it then stands |
| Delete | `CLASS_EDITOR_DELETE` | Removes the class |
| Save a subclass | `CLASS_EDITOR_SAVE_SUBCLASS` | Checks the subclass, writes it, and answers as for a class |
| Delete a subclass | `CLASS_EDITOR_DELETE_SUBCLASS` | Removes the subclass |

Another open class editor is told to reload after every change (`CLASS_EDITOR_UPDATED`).

Deleting a class does not touch the characters of it. They keep their stats and spells and go on playing, but learn no more spells of it. New characters can no longer choose it. Its subclasses are deleted with it. When the last class is deleted, accounts go straight into the game again.

Characters of a deleted subclass lose its spells, passive, resource and look. They keep what they have from the class, and get the default subclass of the class, or are asked to choose again if it has none.

Ctrl+S in the tool window saves the open class or subclass.

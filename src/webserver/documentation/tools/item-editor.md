---
title: Item Editor
description: Create and edit items: name, type, quality, icon, equipment slot, bag size and stats.
order: 100
---

The item editor creates, changes and deletes the rows of the `items` table from inside the game. This page covers the window, every field, the rules the server enforces and how saving works.

How players use items is described in [Inventory and Equipment](#/player-guide/inventory-and-equipment).

## Opening it

```text title="Chat command"
/ie
/itemeditor
```

The editor opens in its own window at route `/item-editor`. Typing the command again closes it.

## Permission

Any one of these lets you in:

- The admin role
- `tools.item_editor` or `tools.*`
- `server.*`

The same rule is applied to every packet the editor sends. A refused packet answers "You don't have permission to use the item editor."

## The window

The editor uses the shared workbench described in [Tools Overview](#/tools/overview/the-editor-workbench).

| Area | Contents |
| --- | --- |
| Side pane | Search field, every item by type, and New |
| Top bar | The open item, its state, then Duplicate, Delete and Save |
| Tabs | General, Equipment, Stats |
| Page | The form, with the "At a glance" card beside it |

:::note The list starts empty
Every item is listed, grouped by type. Equipment is then grouped by slot, and the other types by quality. In a group the lowest level comes first. Everything starts closed: click a heading to open it. The number on a heading is how many items are under it.

The search looks at the name, quality, type and slot, and opens every group with a match.
:::

The **At a glance** card beside the form shows the item as its fields describe it, with its icon in the rarity frame of its quality.

## General tab

| Field | Notes |
| --- | --- |
| Name | Required, up to 255 characters. Must be unique: items are looked up by name. |
| Type | Consumable, Equipment, Material, Quest or Miscellaneous |
| Quality | Common, Uncommon, Rare, Epic or Legendary. Sets the colour of the name and the icon frame. |
| Icon | Picked from the icons the asset server has |
| Level requirement | Shown here for items that are not equipment. At least 1 when set. |
| Sell price | What any vendor pays a player for one, as gold, silver and copper. A new item starts at 1 copper. Nothing at all means vendors will not buy it. Quest items are never bought, whatever is set. |
| Buy price | What a vendor charges for one, as gold, silver and copper, when the NPC sets no price of its own. A new item starts at 4 copper. It cannot be below the sell price, except on quest items. |
| Binding | Does not bind, Soulbound, or Binds when equipped. A soulbound item, or a copy bound to its player, cannot be traded, mailed or listed at the auction house. A copy of an item that binds when equipped is bound the first time it is worn, once its player agrees. |
| Vendors buy it | Off: vendors will not buy it, whatever its sell price, and its tooltip shows no price. |
| Description | Shown in the item's tooltip. Up to 255 characters. |

Players see the sell price at the bottom of the item's tooltip. Which NPCs sell an item is set on the NPC, and an NPC can set its own price for it: see the Vendor & Inn tab of the [NPC Editor](#/tools/npc-editor).

:::note A vendor never charges less than this
An item is always sold for at least its sell price, whatever price a vendor's stock gives it. Otherwise a player could buy it and sell it straight back for a profit. Raising an item's sell price therefore raises what it costs at any vendor that was selling it for less.
:::

### Using it

An item of type Consumable gets a second card on the General tab, **Using it**. It sets what happens when a player uses one from their bags or hotbar.

| Field | Notes |
| --- | --- |
| Restores health | Given at once, up to the most the player can have |
| Restores stamina | The same for stamina |
| Effect lasts | How many seconds it gives its stats to who uses it, up to 86400 (a day). The stats are those on the Stats tab. 0 is no effect. |
| Effect group | Shown when it has an effect. Effects of one group replace each other, and those of different groups add up: with the groups "Elixir" and "Meal", a player has one of each. Capitals do not matter. Empty: only the same item replaces it. |
| Cannot be used in combat | For food and the like. Players in a fight are told it cannot be used. |
| Home item | Makes this the item that takes a player to their home inn. See below. |

A consumable has to restore health or stamina, give an effect, or be the home item. The server refuses to save one that does nothing, and one whose effect has no stats.

Using a consumable takes one from the stack. One that restores health or stamina starts a 30 second cooldown that all of those share; one that only gives an effect has no cooldown. The level requirement on the General tab applies to using it.

An effect is kept with the character, so it goes on after a logout or a restart, and its time runs meanwhile. A change to the item counts for players who have its effect at their next login or use. The **Death ends item effects** [game setting](#/tools/game-settings) says whether dying takes it away.

:::note The home item
One item is the home item. Using it starts a 10 second cast that any damage or movement breaks, takes the player to the inn they set as their home, and then cannot be used again for 1 hour. It is never used up, and players cannot delete, trade or sell it.

Every player is given the home item when they log in without one. Database setup creates it as "Home Stone". You can rename it and give it an icon here, but you cannot turn the switch on for a second item: the server refuses while another item is the home item. Innkeepers are set in the [NPC Editor](#/tools/npc-editor).
:::

## Equipment tab

| Field | Notes |
| --- | --- |
| Equipable | Can be worn from the inventory. Only items of type Equipment can be equipable. |
| Slot | Where it is worn. Required for an equipable item. |
| Sprite sheet | What it looks like on the character when worn. Shown only for the slots that are drawn (see below). None draws it with the sprite sheet named after the item, when there is one. |
| Level requirement | Players below this level cannot equip it |

The slots are: helmet, necklace, shoulderguards, cape, chestplate, wristguards, gloves, belt, pants, boots, ring 1, ring 2, trinket 1, trinket 2, weapon and bag.

### Sprite sheet

Eight slots are drawn on the character, each from its own folder of sprite sheets on the asset server (see [Asset Paths](#/assets/asset-paths)):

| Item slot | Sprite sheets listed from |
| --- | --- |
| Helmet | `armor/helmet` |
| Shoulderguards | `armor/shoulderguards` |
| Necklace | `armor/necklace` |
| Gloves | `armor/gloves` |
| Chestplate | `armor/chestplate` |
| Pants | `armor/pants` |
| Boots | `armor/boots` |
| Weapon | `armor/weapon` |

The other slots are not drawn, so they have no sprite sheet. With none picked, the item is drawn with the sheet whose name is the item's name in lower case, as before the field existed. Players already wearing the item see a new sheet the next time they equip it or log in.

The bag slot adds a card of its own.

### Bag

| Field | Notes |
| --- | --- |
| Bag slots | Extra inventory slots the bag gives. Cannot be negative. |

## Stats tab

The stats an item gives while worn:

| Field | Unit |
| --- | --- |
| Armor | |
| Damage | |
| Healing | Added to the wearer's heals. Damage does not add to them. |
| Health | |
| Stamina | |
| Critical chance | % |
| Critical damage | % |
| Avoidance | |

Leave a stat empty for an item that does not give it.

## Saving

| Action | Packet | Server behaviour |
| --- | --- | --- |
| Open | `ITEM_EDITOR_LIST` | Sends the types, qualities, slots, icons and the item count |
| List | `ITEM_EDITOR_SEARCH` | Returns the items whose name holds `query`, or every item when it is empty. The editor asks for every item |
| Save | `ITEM_EDITOR_SAVE` | Validates, then inserts or updates the `items` row and refreshes the item cache |
| Delete | `ITEM_EDITOR_DELETE` | Deletes the row and refreshes the item cache |

Open is answered with `ITEM_EDITOR_DATA` and the list with `ITEM_EDITOR_RESULTS`. Save and Delete are answered with `ITEM_EDITOR_RESULT`. After a successful change, every other online account that may use the editor receives `ITEM_EDITOR_UPDATED`.

A refused save comes back as sentences such as "An item with that name already exists." or "Equipable items need an equipment slot." The editor shows them at the top of the page, marks the field each one is about and points at its tab.

A saved item is live at once: the server answers from its in-memory item cache, which the save refreshes.

:::warning Items are referred to by name
Loot tables, quest rewards, quest collect objectives and player inventories all point at an item by its name. Before deleting an item, check where it is used, for example in the [Loot Editor](#/tools/loot-editor) and the [Quest Editor](#/tools/quest-editor).
:::

## Tips

- Use Duplicate to build a set: make the helmet, duplicate it for each slot, then change name, slot, icon and stats.
- Use the Quest type for items that exist only for a Collect objective, so players can tell them apart.
- Bags are equipment in the bag slot. Set Equipable on, Slot to bag, then Bag slots.
- After creating an item, try it with "Give item" in the [Control Panel](#/tools/control-panel) or the Inventory tab of the [Player Editor](#/tools/player-editor).

---
title: Item Preview
description: See armor and weapons worn on the player in every animation at once, and find art that is missing or broken.
order: 101
---

The item preview shows the player wearing the items you pick, in every animation of the player's sprite sheet at the same time. Use it to check new armor before players see it, with items of the game or with art files of your computer that are not in the game yet. It only reads: nothing you do in it is saved, and no player is changed.

## Opening it

```text title="Chat command"
/ip
/itempreview
```

The preview opens in its own window at route `/item-preview`. Typing the command again closes it. The staff bar has a button for it next to the Item Editor's.

The game client opens this tool itself instead of asking the server, so the command works only for an account that may use the [Item Editor](#/tools/item-editor). For anyone else it goes to the server, which does not know it.

## Permission

The preview uses the item editor's permission: the admin role, `tools.item_editor`, `tools.*` or `server.*`. The button and the command follow the list of tools the server sends when you log in, and the server checks the permission again on every packet the preview sends.

## The window

**The list** holds every item of a slot that is drawn on the character, under the same headings as in the item editor, with search. Click an item to put it on, and click it again to take it off. An item tagged **No art** has no sprite sheet on the asset server. The game server reads the list of sheets once, so an item with a new sheet can keep the tag until you put it on, which looks for the sheet itself.

**Worn** lists the slots that are drawn, with what is in each. One item fits in each slot, so a full set can be worn together. The cross takes one item off, and **Clear all** takes off everything. Rings, trinkets and bags are not drawn on the character, so they are not listed.

**Your own art** lists the files you added from your computer. See below.

**Animations** has a picture for each animation of the player's sheet, such as standing, walking, casting and riding. An animation added to the sheet later shows up by itself.

| Control | What it does |
| --- | --- |
| Direction | One direction for all pictures, or **All directions** for a picture of each |
| Mount | The mount under the rider in the riding animations. **None** shows the rider alone |
| Speed | From a quarter of the game's speed to twice as fast |
| Zoom | Whole numbers only, so each pixel of the art stays sharp |
| Pause and Play | Stops and starts every animation |
| Previous frame, Next frame | Moves every picture by one change of its own frames, and pauses |

Click a picture to see it larger, with the frame the body and head are on.

## Art that is not in the game yet

Drop PNG files anywhere in the window, or click **Add files**. You can drop several files, or a folder of them, to see a whole set. Each file is worn at once and replaces what was in its slot. Files stay in the window: nothing is uploaded, and they are gone when you close it.

- **Slot.** The preview reads the slot from the file's name, such as `iron_helmet.png` or `frost_boots.png`, or from the item that already uses a sheet of that name. When it cannot tell, pick the slot under the file. Pick **Mount** for a mount's sheet.
- **Size and frames.** A picture has to be laid out like the game's own sheets. A file in the helmet slot is read with the frames of `armor_head_base`, a mount with those of `player_mount_base`, and all others with those of `armor_body_base`. A picture that is too small for its frames is marked.
- **Frames of its own.** To try other frames, add a JSON file in the format of those templates with the same name as the picture, such as `iron_helmet.json`. One picture and one JSON file added together belong to each other whatever their names are.
- **Changes show by themselves.** Save the file in your drawing program and the preview shows it within about a second. While paused, it stays on the same frame. A browser that cannot watch files says **Add it again after a change** under the file.

**Take off** and **Wear** compare the new art with an item of the game, and the cross removes the file from the window.

To put finished art in the game, see [Asset Paths](#/assets/asset-paths).

## Missing and broken art

A picture with a problem is outlined in red and tagged **Broken art**. A line under it names the sheet and says what is wrong, and a line at the top of the window counts the pictures with a problem.

| Line | Meaning |
| --- | --- |
| the asset server has no such sheet | There is no sheet of that name, or it has no animation template |
| its frames could not be loaded, its picture could not be loaded | The asset server did not answer, or the file is damaged |
| its frames are not set up right | The animation template is not valid, so the game cannot draw the sheet |
| no frames for this animation | The template lacks the animation. When the game draws another one in its place, the line says which |
| no frames for this direction | The template has the animation, but not facing this way |
| its picture is 640 x 128, and its frames need 1280 x 128 | The picture is smaller than the template says, so some frames are empty |

A gray line, such as "nothing drawn here", is only a hint: the frames are there but empty. That is often meant, as for boots hidden behind a mount, but it can also be a frame that was never drawn.

A sheet that cannot be drawn is left out, and the rest of the set is shown as usual. After you change a sheet, restart the asset server and open the preview again, because the window keeps the sheets it has loaded.

## Same picture as the game

The preview puts the layers together with the game client's own code, so the order of the layers, the frames, their timing and their offsets are those of the game. It shows the body and head your own character has.

An item is drawn with its **Sprite sheet** field from the item editor. When that is empty, it is drawn with the sheet named after the item in lower case. See [Asset Paths](#/assets/asset-paths).

## Packets

| Action | Packet | Answer |
| --- | --- | --- |
| Open | `ITEM_EDITOR_LIST` | `ITEM_EDITOR_DATA`: the slots, which of them are drawn, and the sheets there are |
| List the items | `ITEM_EDITOR_SEARCH` | `ITEM_EDITOR_RESULTS`: every item |

The game window passes on only these two, so the preview cannot save or delete an item. When someone else changes an item, `ITEM_EDITOR_UPDATED` makes the preview read the list again.

---
title: Particle Editor
description: Build particle effects with a live preview: look, light and glow, emission, motion, and time and weather rules.
order: 120
---

Particles are the small visual effects attached to NPCs, spells, mounts and map objects: sparks, smoke, glows and lights. The particle editor creates and tunes them with a preview that runs each particle the way the game does. This page covers the window, every setting, the permissions involved and how saving works.

## Opening it

```text title="Chat command"
/pe
/particleeditor
```

The editor opens in its own window at route `/particle-editor`. Typing the command again closes it.

## Permission

| Step | Needs | What happens without it |
| --- | --- | --- |
| Open the editor and list particles | `tools.particle_editor` or `tools.*` | "You don't have permission to use this command" |
| Save a particle | `server.admin` or `server.*` | "You do not have permission to save particles." |
| Rename a particle | `server.admin` or `server.*` | "You do not have permission to rename particles." |
| Delete a particle | `server.admin` or `server.*` | "You do not have permission to delete particles." |

:::warning Opening is not enough to save
`tools.particle_editor` only opens the window and loads the list. Creating, saving, renaming and deleting all need `server.admin` or `server.*`. Without it a new particle is simply never created, and the editor reports that the server did not add it. The admin role on its own opens nothing here.
:::

## The window

The editor uses the shared workbench described in [Tools Overview](#/tools/overview/the-editor-workbench).

| Area | Contents |
| --- | --- |
| Side pane | Search field, the list of particles, and New |
| Top bar | The open particle, its state, then Rename, Revert, Duplicate, Delete and Save |
| Page | The settings as cards, with the live Preview card beside them |

| Button | What it does |
| --- | --- |
| New | Asks for a name and creates the particle. It starts as a small white dot. |
| Rename | Gives the particle another name and updates what refers to it |
| Revert | Puts the form back to the last saved values |
| Duplicate | Asks for the name of the copy and creates it |
| Delete | Deletes the particle after a confirmation |
| Save | Saves the settings. Ctrl+S does the same. |

### Names

A particle's name is what NPCs, spells and mounts refer to it by. Names must be unique, ignoring case, and cannot contain commas, because references are stored as comma separated lists.

### Preview

The Preview card runs the particle continuously as you change settings. Its two buttons pause or run the preview and start it over. Facts under the canvas summarise the particle.

A static light also shows the light it throws on the ground, as it looks at night. A light with an opacity of 0 is seen by that light alone. The game lights the ground only for a Size of 6 or more and a Glow intensity of 1 or more: the line under the canvas says when a particle has less.

The preview has no wind, so "Affected by weather" can only be judged in the game.

## Settings

### Look

| Setting | Notes |
| --- | --- |
| Size | Pixels |
| Opacity | 0 cannot be seen, 1 is solid |
| Colour | The colour of the round particle |
| Z-index | Its place in the drawing order |
| Visible | Off: the game does not draw it. When a time window is set, the window decides instead. |
| Shape | **Round** (the default) is a soft dot. **Star** is a glint with four points, for sparkles: use a Size of 7 or more, a short Lifetime and a smaller size at the end. **Ring** is one whole ring, such as a halo: Spread X and Spread Y are its width and height, Size is how thick its front is, and Glow softens it. A flat ring is shaded as if seen from above, deeper at the back and lighter in front. Turn on Static light for one that stays. The other shapes have a hard edge, and Size is how long they are. **Spark**, **Flame**, **Drop** and **Shard** point the way they fly. **Bolt**, **Slash**, **Orb**, **Nova**, **Wisp**, **Leaf** and **Chip** lie any way and tumble with Spin. All but Drop, Leaf and Chip are eaten away as they age instead of fading. **Smolder** is a soft patch of heat. On the ground of a spell it is not strewn about: all of that ground smolders in its Color, with small embers, for as long as the spell lies there. **Ray** is an upright cross of light, **Rune** a sign in outline that tumbles with Spin, and **Toll** a thin broken ring. **Nova**, **Slash**, **Ray**, **Rune** and **Toll** open at once and linger at their size at the end. An image takes the place of any. Saved as `shape`. |
| Hot middle | 0 to 1: how much of a shape with a hard edge is white hot, as the heart of a flame is. At 0 it is all in its own color. Saved as `core`. |
| Size variation | 0 to 1: how much smaller some are than others. At 0 all have the same size. Saved as `vary`. |
| Blend | **Light** (the default) adds the particle's light to what is behind it: right for glows, sparks and fire, but white adds nothing to white, so a white particle cannot be seen over snow. **Normal** lays its colour over what is behind it, as paint does: right for smoke, dust and steam, which then show on bright ground too. An image is always laid over. Saved as `blend` (`light` or `normal`) in the `particles` table. |

### Light and glow

| Setting | Notes |
| --- | --- |
| Brightness | Light the whole particle gives off, day and night. 1 is as drawn, above 1 is brighter. |
| Glow intensity | How strong the halo is. At 0 there is none. |
| Glow radius | How far the halo reaches, in pixels. At 0 it is sized from the particle. |
| Static light | One steady light at the particle's position: no emission, lifetime or movement, and no spread except for the size of a Ring. On a character it lasts as long as what shows it. |
| Light on the ground | 0 to 1: how much of the night's dark it lifts from the ground around it, so the ground shows its own colors again. At 0 a glow of 1 or more on a particle of 6 pixels or larger still tints the ground. |
| Flicker | 0 to 1: how much its light wavers, and how far a flame leans. 0 is steady. |
| Hover | How far it floats up and down from its place, in pixels, as a halo does. At 0 it stays still. Particles with the same Hover and Hover time float together. Saved as `hover`. |
| Hover time | The seconds one float up and down takes: longer is slower. Saved as `hover_time`. |

Lights do not add up: where several reach the same ground, they merge smoothly, only a little brighter than the brightest of them. A light also throws the shadows of players, NPCs and creatures away from it, darker the closer they stand (see the Character shadows and Shadows thrown by lights game settings).

### Over its life

What each particle turns into as it ages, as a flame goes from orange to red and thins out. A static light does not age.

| Setting | Notes |
| --- | --- |
| Fade in | 0 to 1: the share of its life it takes to appear. 0.4 unless set; at 0 it is there at once, as smoke at the mouth of a chimney is. Saved as `fade_in`. |
| Size at the end | Pixels. At 0 it keeps its size. |
| Changes color | On: it goes from its color to the color at the end. |
| Color at the end | The color it has when its life is over |

Light adds up: where many particles overlap, a pale color turns white. For fire, use a deep orange with little blue in it, or the Normal blend.

### Image

| Setting | Notes |
| --- | --- |
| Image | A sprite from the asset server in place of the round particle, drawn as wide as Size. "None" keeps the round particle. With an image, the colour only tints the glow. |

### Emission

| Setting | Unit | Notes |
| --- | --- | --- |
| Lifetime | ms | How long each particle lasts |
| Interval | frames | Frames from one particle to the next. The game counts 60 a second. |
| Max amount | | The most that are alive at once |
| Stagger time | ms | Each lasts up to this much longer, at random, so they do not all fade together |

**Where they start** is measured from what emits them. X grows to the right, Y grows downward.

| Setting | Unit | Notes |
| --- | --- | --- |
| Position X, Position Y | px | Offset from the emitter |
| Spread X, Spread Y | px | Each particle starts at random within this width |
| Only on the edge | On or off | Each particle starts on the edge of the oval the spread makes, evenly around it, for a ring or a halo. For a solid one, use many small particles that all live equally long. Saved as `ring`. |

### Position by facing

For a particle that players or creatures wear, such as the look of a class: where it sits for each way its wearer faces. Up, down, left and right each have a choice of their own.

| Choice | What it does |
| --- | --- |
| Normal position | Uses **Position X** and **Position Y** above |
| Its own position | Uses an X and Y of its own, in px |
| Not shown | The particle is hidden while its wearer faces that way |

Walking diagonally counts as facing left or right. The preview shows the normal position. The choices are kept in the `directions` column, which is empty while all four are normal.

### Motion

| Setting | Unit | Notes |
| --- | --- | --- |
| Velocity X, Velocity Y | px/s | The speed each particle starts with |
| Gravity X, Gravity Y | px/s² | A steady pull, added every second |
| Burst | px/s | How fast each flies outward from the middle, in pixels a second, on top of Velocity: for what a blow throws off. Less than 0 draws them in to the middle, best with Ring on. All of them leave at once as the effect begins, and again with each new hit. A particle with Burst or Drag is not held to its Velocity. Saved as `burst`. |
| Drag |  | How quickly the air slows them. A high Burst with some Drag starts fast and hangs. At 0 they keep their speed. Saved as `drag`. |
| Spin | °/s | Degrees a second a shape that does not point its way tumbles, some one way and some the other. Saved as `spin`. |
| Aim |  | 0 to 1: how much of what bursts out of a hit flies on the way the spell came. At 0 it flies all round, as it also does when nothing flew there. Saved as `aim`. |
| Orbit | °/s | How fast those that start on a ring (Ring on) go around it. Less than 0 goes the other way. Saved as `orbit`. |
| Weave | px | How far to each side the trail of a spell in flight winds, as two strands that cross. Saved as `weave`. |
| Delay | ms | How long after an effect begins the first is given off, so that a hit is seen in steps. Saved as `delay`. |

### Time and weather

| Setting | Notes |
| --- | --- |
| Affected by time | Only show it for part of the day, by the server's clock |
| Shows from, Until | The time window, used when "Affected by time" is on |
| Affected by weather | The wind pushes it sideways in the game. See [Weather Editor](#/tools/weather-editor/wind). |

## Saving

The particle editor's conversation is indirect. The server does not answer a request from here by name. Instead the game window asks for the particle list again shortly after each create, duplicate, rename or delete and passes it to the tool window, which checks whether what it asked for is now there and then reports "done" or "not done".

| Action | Packet | Server behaviour |
| --- | --- | --- |
| Open, refresh | `LIST_PARTICLES` | Sends every particle as `PARTICLE_LIST` |
| Create, Save, Duplicate | `SAVE_PARTICLE` | Adds the particle or updates the one with that name, then sends the update to players |
| Rename | `RENAME_PARTICLE` | Renames the particle and every NPC, spell and mount reference to it |
| Delete | `DELETE_PARTICLE` | Removes the particle |

Particles are stored in the `particles` table of the game database. A saved particle is pushed to connected players, so effects in the world change as you save.

### Renaming

Rename updates the references the server holds: NPCs, spells and mounts. The chat notification afterwards says how many were updated.

:::warning Map objects keep the old name
Particles placed in a map file are not renamed. The notification tells you how many map objects still use the old name. Rename them in the map as well, or those effects stop showing.
:::

## Where particles are used

| Place | Set in |
| --- | --- |
| Around an NPC | Effects tab of the [NPC Editor](#/tools/npc-editor) |
| On a spell's projectile or cast, and on effect targets | Looks section and effect cards of the [Spell Editor](#/tools/spell-editor) |
| On mounts | The mount's particle list |
| At fixed spots on a map | Particle objects in the map file |

## Tips

- Start from Duplicate. A torch flame, a campfire and a brazier differ in a few numbers only.
- For a lamp or window light, turn on Static light and set Brightness and Glow. No emission settings are needed.
- For smoke or mist, use Blend Normal with a mid grey, a low Opacity, a long Lifetime, a small upward Velocity (negative Y) and a wide Spread. A grey shows against both grass and snow; white only against dark ground.
- Keep Max amount low. Every NPC or spell that uses the particle multiplies it.
- Use "Affected by time" for effects that belong to the night, such as fireflies or street lamps.
- Decide on names early. Renaming is safe for NPCs, spells and mounts, but map files have to be fixed by hand.

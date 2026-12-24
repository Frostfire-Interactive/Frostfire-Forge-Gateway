---
title: World Map Editor
description: Give a map a picture of your own for its world map, and choose the places it names.
order: 32
---

The world map editor sets what players see when they press **M**: the picture the map is drawn with, the names on it, and whether its zones are drawn. Every map has its own.

A map that was never opened here needs nothing. Its world map is drawn from the map's own tiles, with its zones, towns and caves on it.

## Opening it

```text title="Chat command"
/worldmap
```

The editor opens in its own window at route `/world-map-editor`. Typing the command again closes it.

## Permission

Any one of these lets you in:

- The admin role
- `tools.worldmap_editor` or `tools.*`
- `server.admin` or `server.*`

Guests are always refused. Permission is checked again on every packet the editor sends.

## The window

The editor uses the shared workbench described in [Tools Overview](#/tools/overview/the-editor-workbench). The side pane lists every map:

| Group | What is in it |
| --- | --- |
| Worlds | The large open maps |
| A zone | The maps whose entrance is in that zone, by type: Dungeons, Raids, Buildings and Other maps. A room reached through another map is listed where that map's entrance is |
| No way in | Maps no warp or portal leads to |

The groups start closed, except the worlds and the group of the map you are on. The search looks at map names, dungeon names, zones and the places on a map, and opens every group with a match.

A map with no places yet says "no places". Inns, shops, caves, buildings and dungeons are marked on its world map all the same: those marks come from the map, not from this editor.

## Picture

Select **Upload a picture**, or drop a file on the map. Players see it once you save.

| Rule | Value |
| --- | --- |
| File types | PNG, JPEG or WebP |
| Shape | The same shape as the map. Another shape is stretched to fit, and the editor warns you |
| File size | The editor refuses a file too large for one packet and says how large it may be |

The picture is drawn over the whole map at every zoom, in place of the map's tiles. Around it the screen takes the color of the picture's own edge. Pins, names, quest spots and players are drawn on top of it. The minimap keeps the map's own tiles.

To go back to the map's own tiles, select the trash button on the Picture card and save.

**Draw zone names and borders** is on for every map. Turn it off when the picture has names and borders of its own.

## Places

A place is a name on the map. **Add place** puts one where you stand, or in the middle of the map when you are on another one. Drag its dot on the picture to move it.

| Field | Notes |
| --- | --- |
| Name | Up to 64 characters |
| Size | When the name shows. Large and medium names show from the furthest out, small ones closer. Large names are written larger |
| X, Y | Where it is, in map pixels |

A place near a group of houses is taken as the name of that town, and stands on the town's pin. A name with no room beside its pin is left out until the player zooms in, largest places first.

## Saving

A save reaches every player on the map at once. The places are kept in the `map_places` table, and the picture on the asset server as `worldmaps/<map>.png`, `.jpg` or `.webp` in its assets folder. When the picture cannot be saved, nothing else is saved either and the editor says why.

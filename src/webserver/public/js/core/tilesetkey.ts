// A tileset's key, as the tile sound, wave, snow and reflection lists name it. Kept apart from tilesounds.ts, which loads
// the audio and the whole game with it, so the map renderers (glmap, glmap-mobile) can load on their own.

/** A tileset's key in the list: its picture's file name without the extension, in lower case ("environment"). */
export function tilesetKey(ts: any): string {
  const image = String(ts?.image ?? "").split(/[\\/]/).pop() ?? "";
  return (image.replace(/\.[^.]+$/, "") || String(ts?.name ?? "")).trim().toLowerCase();
}

// Where the round minimap looks: at the player, but never past the edge of the map, as the game's own camera.

export interface MinimapView {
  /** What is in the middle, in map px. */
  x: number;
  y: number;
  /** Minimap px per tile: the zoom asked for, or closer where the map would not fill the minimap. */
  pxPerTile: number;
}

/** `radius` is the minimap's own, in its px; `most` the map px a minimap px may stand for at most (none: as many as the zoom asks). */
export function minimapView(map: { width: number; height: number; tilewidth?: number; tileheight?: number }, player: { x: number; y: number }, pxPerTile: number, radius: number, most = Infinity): MinimapView {
  const tw = map.tilewidth || 16, th = map.tileheight || 16, w = map.width * tw, h = map.height * th;
  const scale = Math.min(tw / pxPerTile, most, Math.min(w, h) / (radius * 2)), reach = radius * scale;
  const within = (at: number, size: number) => Math.min(size - reach, Math.max(reach, at));
  return { x: within(player.x, w), y: within(player.y, h), pxPerTile: tw / scale };
}

/** Where the player's own mark goes, from the middle of the minimap: in a corner of the map it is held to the rim. */
export function heldToRim(dx: number, dy: number, rim: number): { dx: number; dy: number } {
  const far = Math.hypot(dx, dy);
  return far > rim ? { dx: (dx / far) * rim, dy: (dy / far) * rim } : { dx, dy };
}

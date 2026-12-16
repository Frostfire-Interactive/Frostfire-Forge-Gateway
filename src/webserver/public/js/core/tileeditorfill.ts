// The map editor's fill tool: which tiles one click changes. It only reads the map; tileeditor.ts makes the changes.

export interface FillChange { chunkX: number; chunkY: number; layerName: string; tileX: number; tileY: number; oldTileId: number; newTileId: number }

interface FillMap {
  width: number;
  height: number;
  chunkSize: number;
  loadedChunks: Map<string, { width: number; layers: Array<{ name: string; data: ArrayLike<number> }> }>;
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/**
 * The tiles of a layer that are like the one at x, y and touch it side by side, each with what it becomes. `pattern`
 * (rows of tiles) is repeated from x, y on. It stays on the map and in the chunks that are loaded: the tiles of others
 * are not known, so `cut` says that it stopped at one.
 */
export function fillChanges(map: FillMap, layerName: string, x: number, y: number, pattern: number[][]): { changes: FillChange[]; cut: boolean } {
  const changes: FillChange[] = [];
  const { width, height, chunkSize } = map;
  const rows = pattern.length, cols = pattern[0]?.length ?? 0;
  const onMap = (tx: number, ty: number) => tx >= 0 && ty >= 0 && tx < width && ty < height;
  if (!rows || !cols || !onMap(x, y)) return { changes, cut: false };

  const cellAt = (tx: number, ty: number) => {
    const chunkX = Math.floor(tx / chunkSize), chunkY = Math.floor(ty / chunkSize);
    const chunk = map.loadedChunks.get(`${chunkX}-${chunkY}`);
    const layer = chunk?.layers.find((one) => one.name === layerName);
    if (!chunk || !layer) return null;
    const tileX = tx - chunkX * chunkSize, tileY = ty - chunkY * chunkSize;
    return { chunkX, chunkY, tileX, tileY, tile: layer.data[tileY * chunk.width + tileX] ?? 0 };
  };

  const from = cellAt(x, y);
  if (!from) return { changes, cut: false };
  let cut = false;
  const open = [y * width + x];
  const seen = new Set(open);
  while (open.length > 0) {
    const at = open.pop()!;
    const tx = at % width, ty = Math.floor(at / width);
    const cell = cellAt(tx, ty);
    if (!cell) cut = true;
    if (!cell || cell.tile !== from.tile) continue;
    const newTileId = pattern[(((ty - y) % rows) + rows) % rows]![(((tx - x) % cols) + cols) % cols]!;
    if (newTileId !== cell.tile) {
      changes.push({ chunkX: cell.chunkX, chunkY: cell.chunkY, layerName, tileX: cell.tileX, tileY: cell.tileY, oldTileId: cell.tile, newTileId });
    }
    for (const [dx, dy] of NEIGHBOURS) {
      const next = (ty + dy) * width + tx + dx;
      if (!onMap(tx + dx, ty + dy) || seen.has(next)) continue;
      seen.add(next);
      open.push(next);
    }
  }
  return { changes, cut };
}

/** A list in parts of at most `size`. */
export function inBatches<T>(list: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
}

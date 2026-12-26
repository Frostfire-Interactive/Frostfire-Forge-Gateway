import { describe, expect, test } from "bun:test";
import { cellKey as key, groundLayer, mirrorLine, posesFacingBack, reflectCells, reflectGids, softWater, standingFeet, standingReflected, standingTiles, waterMask, waterPalette } from "../webserver/public/js/core/reflection.ts";

// layers: water at z 0, decorations at z 1, the layer sorted with the characters at z 2.5, roofs at z 3
const cuts = [{ key: 1 }, { key: 2, player: true }, { key: 3 }];

/** One chunk of 4 x 2 tiles: each layer's data by row. */
function mapWith(layers: Array<{ name: string; zIndex: number; rows: number[][] }>) {
  const chunk = { width: 4, height: 2, layers: layers.map((l) => ({ name: l.name, zIndex: l.zIndex, data: l.rows.flat() })) };
  return { chunkSize: 4, layerCuts: cuts, loadedChunks: new Map([["0-0", chunk]]) };
}

describe("reflections", () => {
  test("the tiles on the list reflect, on every map that uses their tileset", () => {
    const tilesets = [{ firstgid: 1, key: "water" }, { firstgid: 50, key: "grass" }];
    expect([...reflectGids(tilesets, { water: [0, 2], grass: [1] }, (ts) => ts.key)].sort((a, b) => a - b)).toEqual([1, 3, 51]);
  });

  test("only the layers drawn under the characters count as ground", () => {
    expect(groundLayer(0, cuts)).toBe(true);
    expect(groundLayer(1, cuts)).toBe(true);
    expect(groundLayer(2.5, cuts)).toBe(false);
    expect(groundLayer(3, cuts)).toBe(false);
  });

  test("a cell reflects when its top ground tile does, with that tile", () => {
    const map = mapWith([
      { name: "water", zIndex: 0, rows: [[1, 1, 1, 9], [1, 1, 1, 1]] },
      // a lily pad laid over the water, a tree sorted with the characters, a roof over everything
      { name: "deco", zIndex: 1, rows: [[0, 7, 0, 0], [0, 0, 0, 0]] },
      { name: "trees", zIndex: 2.5, rows: [[0, 0, 8, 0], [0, 0, 0, 0]] },
      { name: "roofs", zIndex: 3, rows: [[0, 0, 0, 0], [0, 0, 0, 8]] },
      { name: "collision", zIndex: 5, rows: [[1, 1, 1, 1], [1, 1, 1, 1]] },
    ]);
    expect(reflectCells(map, new Set([1]), 0, 0, 3, 1)?.gids).toEqual(new Int32Array([1, 0, 1, 0, 1, 1, 1, 1]));
    // (a rect that goes past the map)
    expect(reflectCells(map, new Set([1, 9]), 2, -1, 5, 0)).toEqual({ x0: 2, y0: -1, across: 4, down: 2, gids: new Int32Array([0, 0, 0, 0, 1, 9, 0, 0]) });
  });

  test("mirrored about the feet over water below them, about the top of the head when the water lies only above them", () => {
    // water from y 100 down
    const below = (_x: number, y: number) => y >= 100;
    expect(mirrorLine(98, 50, 0, below)).toBe(98);
    // water up to y 40 only: a character on the south shore. The reflection starts at the head, not twice the
    // head's distance from the water's edge away from it
    const above = (_x: number, y: number) => y < 40;
    expect(mirrorLine(98, 42, 0, above)).toBe(42);
    // the water's edge at the shoulders: the reflection still starts at the head, all of it over the water
    expect(mirrorLine(98, 42, 0, (_x, y) => y < 60)).toBe(42);
    // the water's edge well above the head: the far end of the reflection reaches it
    expect(mirrorLine(98, 42, 0, (_x, y) => y < 20)).toBe(42);
    // too far for that: down, as usual
    expect(mirrorLine(98, 42, 0, (_x, y) => y < -50)).toBe(98);
    // water on both sides: the nearer
    expect(mirrorLine(98, 42, 0, (_x, y) => y < 20 || y > 106)).toBe(98);
    expect(mirrorLine(98, 42, 0, (_x, y) => y < 38 || y > 120)).toBe(42);
    // a shore at a slant: water at the shoulder's side is enough
    expect(mirrorLine(98, 42, 0, (x, y) => x >= 8 && y < 30)).toBe(98);
    expect(mirrorLine(98, 42, 0, (x, y) => x >= 8 && y < 30, 12)).toBe(42);
    // no water near: down, as usual
    expect(mirrorLine(98, 50, 0, () => false)).toBe(98);
  });

  test("mirrored up into the water above, the reflection shows the side facing it: the face of one looking into it", () => {
    expect(posesFacingBack("idle_up")).toEqual(["idle_down"]);
    expect(posesFacingBack("walk_up")).toEqual(["walk_down"]);
    expect(posesFacingBack("idle_down")).toEqual(["idle_up"]);
    // a diagonal turns, then falls back to the straight pose
    expect(posesFacingBack("walk_upleft")).toEqual(["walk_downleft", "walk_down"]);
    expect(posesFacingBack("idle_downright")).toEqual(["idle_upright", "idle_up"]);
    // facing east or west: the same side either way
    expect(posesFacingBack("walk_left")).toEqual([]);
    expect(posesFacingBack("idle")).toEqual([]);
  });

  // 4 x 4 tiles: 1 all water (blue, a grey rock px), 2 water on its top half and grass below, 3 with a clear top half
  const BLUE = [40, 90, 200, 255], GRASS = [60, 160, 50, 255], ROCK = [120, 120, 120, 255], CLEAR = [0, 0, 0, 0];
  const tiles: Record<number, (x: number, y: number) => number[]> = {
    1: (x, y) => (x === 0 && y === 0 ? ROCK : BLUE),
    2: (_x, y) => (y < 2 ? BLUE : GRASS),
    3: (_x, y) => (y < 2 ? CLEAR : GRASS),
  };
  const pixels = (gid: number, each: (r: number, g: number, b: number, a: number, x: number, y: number) => void) => {
    const tile = tiles[gid];
    if (!tile) return false;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) each(...(tile(x, y) as [number, number, number, number]), x, y);
    return true;
  };

  test("the water's colours are the open water's, less the odd fleck", () => {
    const palette = waterPalette([1], new Map(), pixels)!;
    expect(palette.size).toBe(1);
    // (a narrow stream with no open water: its tiles' commonest colours)
    expect(waterPalette([], new Map([[2, 3]]), pixels)!.size).toBe(1);
    expect(waterPalette([9], new Map(), pixels)).toBeNull();
  });

  test("a shore tile reflects only where it shows water, or shows the water under it", () => {
    const palette = waterPalette([1], new Map(), pixels)!;
    // 2 x 2 px cells
    expect([...waterMask(2, palette, 2, 2, 2, 2, pixels)!]).toEqual([255, 255, 0, 0]);
    expect([...waterMask(3, palette, 2, 2, 2, 2, pixels)!]).toEqual([255, 255, 0, 0]);
    // all water (the rock aside: one px of four in its cell): the cell over it reflects less
    expect([...waterMask(1, palette, 2, 2, 2, 2, pixels)!]).toEqual([191, 255, 255, 255]);
  });

  test("nothing reflects without a list, or where no chunk is loaded", () => {
    const map = mapWith([{ name: "water", zIndex: 0, rows: [[1, 1, 1, 1], [1, 1, 1, 1]] }]);
    expect(reflectCells(map, new Set(), 0, 0, 3, 1)).toBeNull();
    expect(reflectCells(map, new Set([1]), 4, 0, 7, 1)).toBeNull();
  });

  test("the water's edge is softened, each px the mean of those round it, and open water is water all over", () => {
    // 1: all water, 2: a shore tile, 0: land
    const across = 9, down = 8, shore = new Uint8Array(16).map((_, i) => (i % 4) * 85);
    const gids = new Int32Array(across * down).map((_, k) => { const x = k % across, y = Math.floor(k / across); return x + y < 4 ? 0 : x + y === 4 || (x === 7 && y === 6) ? 2 : 1; });
    const W = across * 4, H = down * 4, alpha = new Uint8Array(W * H), soft = new Uint32Array(W * H);
    softWater({ x0: 0, y0: 0, across, down, gids }, 4, 4, (gid) => (gid === 2 ? shore : null), alpha, soft);
    const raw = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return 0;
      const gid = gids[Math.floor(y / 4) * across + Math.floor(x / 4)];
      return gid === 1 ? 255 : gid === 2 ? shore[(y % 4) * 4 + (x % 4)]! : 0;
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += raw(x + dx, y + dy);
        expect(alpha[y * W + x]).toBe(raw(x, y));
        expect(soft[y * W + x]! >>> 24).toBe(Math.round(sum / 9));
      }
    }
  });
});

describe("what stands by the water reflects too", () => {
  /** The cells of a picture, one row a string, # a standing tile. */
  const cellsOf = (rows: string[]) => rows.flatMap((row, ty) => [...row].flatMap((c, tx) => (c === "#" ? [key(tx, ty)] : [])));

  test("a whole tree is mirrored about its trunk's foot, the sides of its crown too", () => {
    // as the trees of the main map: the crown's sides end a row over the trunk and its roots
    const feet = standingFeet(cellsOf([
      ".####.",
      "######",
      "######",
      "######",
      ".#.##.",
    ]));
    expect(new Set(feet.values())).toEqual(new Set([5]));
    expect(feet.size).toBe(25);
  });

  test("things that only touch keep their own foot", () => {
    // a tree (foot 5) beside a fence running down the map (foot 10)
    const feet = standingFeet(cellsOf([
      "##", "##", "##", "##", "##",
      ".#", ".#", ".#", ".#", ".#",
    ]));
    expect(feet.get(key(0, 0))).toBe(5);
    expect(feet.get(key(1, 0))).toBe(10);
    // a column on its own: its own foot; a gap in a column makes two
    const split = standingFeet(cellsOf(["#", "#", ".", "#"]));
    expect(split.get(key(0, 0))).toBe(2);
    expect(split.get(key(0, 3))).toBe(4);
  });

  test("a foot is never taken from further than two rows under a stack's own, however many stacks lead down to it", () => {
    // a slope: each column one row longer than the last
    const feet = standingFeet(cellsOf([
      "######",
      ".#####",
      "..####",
      "...###",
      "....##",
      ".....#",
    ]));
    for (let tx = 0; tx < 6; tx++) {
      const own = tx + 1;
      expect(feet.get(key(tx, 0))! - own).toBeLessThanOrEqual(2);
      expect(feet.get(key(tx, 0))).toBeGreaterThanOrEqual(own);
    }
  });

  test("standing tiles are those of the layer sorted with the characters and the layers over it, lowest first", () => {
    const map = mapWith([
      { name: "water", zIndex: 0, rows: [[1, 1, 1, 1], [1, 1, 1, 1]] },
      { name: "deco", zIndex: 1, rows: [[7, 0, 0, 0], [0, 0, 0, 0]] },
      { name: "trees", zIndex: 2.5, rows: [[0, 8, 0, 0], [0, 9, 0, 0]] },
      { name: "roofs", zIndex: 3, rows: [[0, 5, 0, 0], [0, 0, 0, 6]] },
      { name: "collision", zIndex: 5, rows: [[1, 1, 1, 1], [1, 1, 1, 1]] },
    ]);
    const tiles = standingTiles(map, 0, 0, 3, 1);
    expect(tiles.get(key(1, 0))).toEqual([8, 5]);
    expect(tiles.get(key(1, 1))).toEqual([9]);
    expect(tiles.get(key(3, 1))).toEqual([6]);
    expect(tiles.size).toBe(3);
    // a layer the map editor hides is left out
    expect([...standingTiles(map, 0, 0, 3, 1, (name) => name !== "roofs").values()]).toEqual([[8], [9]]);
    // out of the chunks loaded: nothing
    expect(standingTiles(map, 4, 0, 7, 1).size).toBe(0);
  });

  test("only what is mirrored onto the water is drawn, grouped by foot", () => {
    // a two-tile tree at x 0 (foot row 2) on the bank with water under it; another at x 2 with only grass under it
    const tiles = new Map<number, number[]>([[key(0, 0), [8]], [key(0, 1), [9]], [key(2, 0), [8]], [key(2, 1), [9]]]);
    const water = new Set([key(0, 2), key(0, 3), key(1, 2), key(1, 3)]);
    const groups = standingReflected(tiles, (tx, ty) => water.has(key(tx, ty)));
    expect(groups.length).toBe(1);
    expect(groups[0].foot).toBe(2);
    expect(groups[0].tiles.sort((a, b) => a[2] - b[2])).toEqual([[8, 0, 0], [9, 0, 1]]);
    expect(standingReflected(tiles, () => false)).toEqual([]);
  });
});

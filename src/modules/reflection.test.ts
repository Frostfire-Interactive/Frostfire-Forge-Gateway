import { describe, expect, test } from "bun:test";
import { groundLayer, mirrorLine, posesFacingBack, reflectGids, reflectRuns, waterMask, waterPalette } from "../webserver/public/js/core/reflection.ts";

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

  test("a cell reflects when its top ground tile does, as runs along each row", () => {
    const map = mapWith([
      { name: "water", zIndex: 0, rows: [[1, 1, 1, 9], [1, 1, 1, 1]] },
      // a lily pad laid over the water, a tree sorted with the characters, a roof over everything
      { name: "deco", zIndex: 1, rows: [[0, 7, 0, 0], [0, 0, 0, 0]] },
      { name: "trees", zIndex: 2.5, rows: [[0, 0, 8, 0], [0, 0, 0, 0]] },
      { name: "roofs", zIndex: 3, rows: [[0, 0, 0, 0], [0, 0, 0, 8]] },
      { name: "collision", zIndex: 5, rows: [[1, 1, 1, 1], [1, 1, 1, 1]] },
    ]);
    expect(reflectRuns(map, new Set([1]), 0, 0, 3, 1)).toEqual([[0, 0, 0], [0, 2, 2], [1, 0, 3]]);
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
    // the water's edge too far above the head: no reflection up there, down as usual
    expect(mirrorLine(98, 42, 0, (_x, y) => y < 20)).toBe(98);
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
    expect(reflectRuns(map, new Set(), 0, 0, 3, 1)).toEqual([]);
    expect(reflectRuns(map, new Set([1]), 4, 0, 7, 1)).toEqual([]);
  });
});

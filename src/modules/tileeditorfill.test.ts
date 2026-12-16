import { describe, expect, test } from "bun:test";
import { fillChanges, inBatches } from "../webserver/public/js/core/tileeditorfill.ts";

// The fill tool of the map editor: which tiles one click changes, and to what.

const SIZE = 4;
/** A map of 4 by 4 chunks from rows of digits, one a tile. `missing`: chunks that are not loaded. */
function mapOf(rows: string[], missing: string[] = []) {
  const width = rows[0]!.length, height = rows.length;
  const loadedChunks = new Map<string, any>();
  for (let cy = 0; cy * SIZE < height; cy++) for (let cx = 0; cx * SIZE < width; cx++) {
    const data = Array.from({ length: SIZE * SIZE }, (_, i) => Number(rows[cy * SIZE + Math.floor(i / SIZE)]?.[cx * SIZE + (i % SIZE)] ?? 0));
    if (!missing.includes(`${cx}-${cy}`)) loadedChunks.set(`${cx}-${cy}`, { width: SIZE, layers: [{ name: "Ground", data }, { name: "Trees", data: data.map(() => 0) }] });
  }
  return { width, height, chunkSize: SIZE, loadedChunks };
}
/** The map's rows once the changes are made. */
function after(rows: string[], changes: ReturnType<typeof fillChanges>["changes"]): string[] {
  const out = rows.map((row) => [...row]);
  for (const c of changes) {
    const y = c.chunkY * SIZE + c.tileY, x = c.chunkX * SIZE + c.tileX;
    expect(String(c.oldTileId)).toBe(out[y]![x]!);
    out[y]![x] = String(c.newTileId);
  }
  return out.map((row) => row.join(""));
}
const fill = (rows: string[], x: number, y: number, pattern: number[][], missing: string[] = []) => fillChanges(mapOf(rows, missing), "Ground", x, y, pattern);

describe("fillChanges", () => {
  test("changes the tiles alike that touch, across chunks, and stops at others", () => {
    const rows = ["11111122", "10000012", "10000012", "11101111", "22101222", "22111222"];
    const made = fill(rows, 1, 1, [[5]]);
    expect(after(rows, made.changes)).toEqual(["11111122", "15555512", "15555512", "11151111", "22151222", "22111222"]);
    expect(made.cut).toBe(false);
  });

  test("does not pass between tiles that only meet at a corner", () => {
    const rows = ["0100", "1000", "0000", "0000"];
    expect(fill(rows, 0, 0, [[5]]).changes).toHaveLength(1);
  });

  test("repeats a picked block, starting at the tile clicked", () => {
    const rows = ["0000", "0000", "0000", "0000"];
    expect(after(rows, fill(rows, 1, 1, [[5, 6], [7, 8]]).changes)).toEqual(["8787", "6565", "8787", "6565"]);
  });

  test("a tile that already is what it would become is no change", () => {
    const rows = ["5500", "5500", "0000", "0000"];
    expect(fill(rows, 0, 0, [[5]]).changes).toEqual([]);
    expect(fill(rows, 0, 0, [[5, 6]]).changes).toHaveLength(2);
  });

  test("stays on the map", () => {
    const rows = ["000000", "000000", "000000"];
    const made = fill(rows, 5, 2, [[5]]);
    expect(made.changes).toHaveLength(18);
    expect(made.cut).toBe(false);
    for (const [x, y] of [[-1, 0], [6, 0], [0, 3]] as const) expect(fill(rows, x, y, [[5]]).changes).toEqual([]);
  });

  test("stops at parts of the map that are not loaded, and says so", () => {
    const rows = ["00000000", "00000000", "00000000", "00000000"];
    const made = fill(rows, 0, 0, [[5]], ["1-0"]);
    expect(made.changes).toHaveLength(16);
    expect(made.cut).toBe(true);
  });

  test("works on the layer it is given, and on none that is not there", () => {
    const map = mapOf(["1000", "0000", "0000", "0000"]);
    expect(fillChanges(map, "Trees", 0, 0, [[5]]).changes).toHaveLength(16);
    expect(fillChanges(map, "Roofs", 0, 0, [[5]]).changes).toEqual([]);
  });

  test("with nothing picked nothing changes", () => {
    for (const pattern of [[], [[]]]) expect(fill(["0000"], 0, 0, pattern).changes).toEqual([]);
  });
});

test("a large fill is sent in parts", () => {
  expect(inBatches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  expect(inBatches([], 2)).toEqual([]);
});

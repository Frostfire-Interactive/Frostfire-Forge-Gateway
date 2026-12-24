import { describe, expect, test } from "bun:test";
import { warpsToMark, type QuestWarp } from "../webserver/public/js/core/questwarps.ts";

const warp = (map: string, x: number, y = 0): QuestWarp => ({ map, at: { x, y }, out: { x: x + 10, y } });
const ways = Array.from({ length: 58 }, (_, i) => warp("overworld", i * 1000));

describe("the warps marked toward a quest on another map", () => {
  test("of many warps to a map, only the one that comes out nearest to the quest's place", () => {
    expect(warpsToMark(ways, [{ map: "overworld", x: 31_200, y: 0 }], { x: 0, y: 0 })).toEqual([{ x: 31_000, y: 0 }]);
  });

  test("a quest with several places on a map is marked once, by the warp nearest to any of them", () => {
    const places = [{ map: "overworld", x: 5_400, y: 0 }, { map: "overworld", x: 40_020, y: 0 }];
    expect(warpsToMark(ways, places, null)).toEqual([{ x: 40_000, y: 0 }]);
  });

  test("where the warp comes out counts, not where it stands", () => {
    const crossed = [{ map: "a", at: { x: 0, y: 0 }, out: { x: 900, y: 0 } }, { map: "a", at: { x: 900, y: 0 }, out: { x: 0, y: 0 } }];
    expect(warpsToMark(crossed, [{ map: "a", x: 880, y: 0 }], { x: 900, y: 0 })).toEqual([{ x: 0, y: 0 }]);
  });

  test("a whole map is marked at the warp nearest to the player", () => {
    expect(warpsToMark(ways, [{ map: "overworld", x: null, y: null }], { x: 7_300, y: 0 })).toEqual([{ x: 7_000, y: 0 }]);
  });

  test("one mark for each map with a place, and none for a map no warp leads to", () => {
    const places = [{ map: "overworld", x: 0, y: 0 }, { map: "inn", x: 5, y: 5 }, { map: "far", x: 1, y: 1 }];
    expect(warpsToMark([...ways, warp("inn", 77)], places, null)).toEqual([{ x: 0, y: 0 }, { x: 77, y: 0 }]);
  });

  test("a warp that comes out on an island is not the way to a place on the mainland, however near", () => {
    const island = { ...warp("overworld", 100), part: 9 }, main = { ...warp("overworld", 5_000), part: 0 };
    expect(warpsToMark([island, main], [{ map: "overworld", x: 120, y: 0, part: 0 }], null)).toEqual([{ x: 5_000, y: 0 }]);
    expect(warpsToMark([island, main], [{ map: "overworld", x: 4_900, y: 0, part: 9 }], null)).toEqual([{ x: 100, y: 0 }]);
    // with no way there at all, the nearest is still marked; and one whose part is not known counts as a way
    expect(warpsToMark([island, main], [{ map: "overworld", x: 120, y: 0, part: 4 }], null)).toEqual([{ x: 100, y: 0 }]);
    expect(warpsToMark([warp("overworld", 100), main], [{ map: "overworld", x: 120, y: 0, part: 0 }], null)).toEqual([{ x: 100, y: 0 }]);
  });
});

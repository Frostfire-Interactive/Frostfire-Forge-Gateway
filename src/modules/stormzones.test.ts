import { beforeAll, expect, test } from "bun:test";

let stormAt: typeof import("../webserver/public/js/core/zonestorm.ts").stormAt;
beforeAll(async () => {
  const w = ((globalThis as any).window ??= {});
  w.matchMedia ??= () => ({ matches: false });
  ({ stormAt } = await import("../webserver/public/js/core/zonestorm.ts"));
});

test("a storm that is the map's own weather blows all over a map without zones, however it says it has none", () => {
  for (const map of [{}, { zones: null, deserts: null }, { zones: [] }, { zones: [], deserts: [] }]) {
    expect(stormAt(map, "deserts", true, 5, 5)).toBe(true);
    // one that comes with a tornado needs a desert
    expect(stormAt(map, "deserts", false, 5, 5)).toBe(false);
  }
});

test("on a world with zones it blows only in its own", () => {
  const desert = { bbox: { x: 0, y: 0, w: 10, h: 10 }, outline: [[[0, 0], [10, 0], [10, 10], [0, 10]]] };
  const world = { zones: [{ name: "Dunes" }], deserts: [desert] };
  expect(stormAt(world, "deserts", true, 5, 5)).toBe(true);
  expect(stormAt(world, "deserts", true, 50, 5)).toBe(false);
  expect(stormAt(world, "snowfields", true, 5, 5)).toBe(false);
});

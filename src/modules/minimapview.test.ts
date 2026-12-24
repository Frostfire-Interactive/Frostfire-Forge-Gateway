import { expect, test } from "bun:test";
import { heldToRim, minimapView } from "../webserver/public/js/core/minimapview.ts";

const map = { width: 400, height: 300, tilewidth: 16, tileheight: 16 };

test("in the open the player is in the middle, at the zoom they chose", () => {
  expect(minimapView(map, { x: 3000, y: 2400 }, 4, 122)).toEqual({ x: 3000, y: 2400, pxPerTile: 4 });
});

test("the view never reaches past the map, wherever the player stands and however far they zoom out", () => {
  for (const size of [map, { width: 20, height: 14 }, { width: 900, height: 60 }]) {
    const w = size.width * 16, h = size.height * 16;
    for (const zoom of [8, 3, 1, 0.5]) for (const [x, y] of [[0, 0], [w, h], [w / 2, 0], [w, h / 3], [w / 2, h / 2]] as const) for (const most of [Infinity, 4]) {
      const v = minimapView(size, { x, y }, zoom, 122, most), reach = (122 * 16) / v.pxPerTile;
      expect(v.pxPerTile).toBeGreaterThanOrEqual(zoom);
      expect(v.x - reach).toBeGreaterThan(-0.01);
      expect(v.y - reach).toBeGreaterThan(-0.01);
      expect(v.x + reach).toBeLessThan(w + 0.01);
      expect(v.y + reach).toBeLessThan(h + 0.01);
    }
  }
});

test("the player's mark stays on the minimap in a corner of the map", () => {
  expect(heldToRim(30, 40, 110)).toEqual({ dx: 30, dy: 40 });
  const held = heldToRim(-122, -122, 110);
  expect(Math.hypot(held.dx, held.dy)).toBeCloseTo(110);
  expect(held.dx).toBeCloseTo(held.dy);
});

import { expect, test } from "bun:test";
import { CELL, fallOff, LightField } from "../webserver/public/js/core/lightfield";

const WHITE = [255, 255, 255] as const;
const field = (lights: Array<[number, number]>, at = 0) => {
  const f = new LightField();
  f.start(at, at, at + 480, at + 480);
  for (const [x, y] of lights) f.add(x, y, 200, 0.8, WHITE, 2.2);
  f.finish();
  return { f, on: (x: number, y: number) => f.pixels[((Math.floor(y / CELL) - f.y) * f.width + Math.floor(x / CELL) - f.x) * 4]! };
};

test("a light is brightest at its middle and gone at its edge", () => {
  expect(fallOff(0, 2)).toBe(1);
  expect(fallOff(1, 2)).toBe(0);
  const { on } = field([[240, 240]]);
  expect(on(240, 240)).toBeGreaterThan(200);
  expect(on(340, 240)).toBeLessThan(on(300, 240));
  expect(on(460, 240)).toBe(0);
});

test("a light looks no brighter for others beside it", () => {
  const one = field([[180, 240]]).on(180, 240), four = field([[180, 240], [300, 240], [180, 360], [300, 360]]).on(180, 240);
  expect(four).toBeLessThan(one * 1.06);
});

test("where lights cross there is no crease and no dark line", () => {
  const ring: Array<[number, number]> = [[240, 120], [360, 240], [240, 360], [120, 240]];
  const { on } = field(ring), alone = field([ring[0]!]);
  // along a line across the diagonal, where two reach alike
  let last = 0, bend = 0;
  for (let step = -10; step <= 10; step++) {
    const x = 312 + step * CELL, y = 168 + step * CELL, here = on(x, y), turn = on(x - CELL, y - CELL) + on(x + CELL, y + CELL) - 2 * here;
    if (step > -10) bend = Math.max(bend, Math.abs(turn - last));
    last = turn;
  }
  expect(bend).toBeLessThan(12);
  expect(on(300, 180)).toBeGreaterThan(alone.on(300, 180) * 1.15);
});

test("the light keeps its place in the world as the view moves, and starts dark each frame", () => {
  expect(field([[240, 240]], 3).on(300, 250)).toBe(field([[240, 240]], 0).on(300, 250));
  const { f } = field([[240, 240]]);
  f.start(0, 0, 480, 480);
  f.finish();
  expect(Math.max(...f.pixels.filter((_v, i) => i % 4 !== 3))).toBe(0);
});

test("a grid says whether it still reaches over the view", () => {
  const field = new LightField();
  expect(field.covers(0, 0, 100, 100)).toBe(false);
  field.start(0, 0, 200, 200);
  expect(field.covers(0, 0, 200, 200)).toBe(true);
  expect(field.covers(50, 50, 150, 150)).toBe(true);
  expect(field.covers(100, 0, 300, 200)).toBe(false);
  expect(field.covers(0, -60, 200, 140)).toBe(false);
});

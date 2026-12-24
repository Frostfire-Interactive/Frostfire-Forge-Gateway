import { expect, test } from "bun:test";
import { castBy, castBySun, layOut, underFeet } from "../webserver/public/js/core/castshadow";

const torch = { x: 100, y: 100, reach: 200, power: 1 };

test("a shadow falls away from its light, darker and shorter the nearer it is", () => {
  const near = castBy([torch], 140, 100).cast!, far = castBy([torch], 240, 100).cast!;
  expect(near.angle).toBeCloseTo(0);
  expect(castBy([torch], 100, 40).cast!.angle).toBeCloseTo(-Math.PI / 2);
  expect(near.dark).toBeGreaterThan(far.dark);
  expect(near.length).toBeLessThan(far.length);
  expect(castBy([torch], 301, 100)).toEqual({ cast: null, lit: 0 });
});

test("between two alike lights there is light and no shadow to a side; the nearer one wins", () => {
  const other = { ...torch, x: 200 };
  expect(castBy([torch, other], 150, 100).cast).toBeNull();
  expect(castBy([torch, other], 150, 100).lit).toBeGreaterThan(0.5);
  expect(castBy([torch, other], 130, 100).cast!.angle).toBeCloseTo(0);
  expect(Math.abs(castBy([torch, other], 170, 100).cast!.angle)).toBeCloseTo(Math.PI);
});

test("it neither jumps nor flips as someone walks past a light", () => {
  let last = castBy([torch], 0, 110);
  for (let x = 1; x <= 300; x++) {
    const now = castBy([torch], x, 110), a = last.cast, b = now.cast;
    expect(Math.abs((a?.dark ?? 0) - (b?.dark ?? 0))).toBeLessThan(0.06);
    if (a && b) expect(Math.abs(a.length - b.length)).toBeLessThan(1);
    last = now;
  }
});

test("the shadow under the feet fades with the light of day and comes back by a lamp", () => {
  expect(underFeet(0.35, 0.12, 0, 0)).toBeCloseTo(0.35);
  expect(underFeet(0.35, 0.12, 1, 0)).toBeCloseTo(0.12);
  expect(underFeet(0.35, 0.12, 1, 1)).toBeCloseTo(0.35);
  expect(underFeet(0.1, 0.3, 1, 1)).toBeCloseTo(0.3);
});

test("the sun's shadow falls as the map's does, and there is none at noon or at night", () => {
  expect(castBySun({ offsetX: -10, offsetY: 0, alpha: 0.35 }, 0.35)).toEqual({ angle: Math.PI, length: 20, dark: 1 });
  expect(castBySun({ offsetX: 0, offsetY: 0, alpha: 0 }, 0.35)).toBeNull();
});

test("an outline is laid from the feet along the shadow, and is never flat", () => {
  const down = layOut(Math.PI / 2, 45, 45), up = layOut(-Math.PI / 2, 45, 45);
  expect(down.along.y).toBeCloseTo(1);
  expect(up.along.y).toBeCloseTo(-1);
  expect([down.across.x, up.across.x]).toEqual([1, 1]);
  for (let angle = -Math.PI; angle <= Math.PI; angle += 0.05) {
    const { across, along } = layOut(angle, 45, 45);
    expect(Math.hypot(along.x, along.y)).toBeCloseTo(1);
    expect(Math.abs(across.x * along.y - across.y * along.x)).toBeGreaterThan(0.4);
  }
});

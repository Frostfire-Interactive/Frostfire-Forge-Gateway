import { expect, test } from "bun:test";
import { hoverAt, changesOverLife, flickerAt, LIFE_STEPS, lifeStep, lookAt, mixColor, shownAt, swayOf } from "../webserver/public/js/core/particlelife";

test("a particle goes from its first color and size to its last", () => {
  const flame = { color: "#ffffff", color_end: "#ff0000", size: 12, size_end: 2 };
  expect(changesOverLife(flame)).toBe(true);
  expect(lookAt(flame, 0)).toEqual({ color: "#ffffff", size: 12 });
  expect(lookAt(flame, LIFE_STEPS - 1)).toEqual({ color: "#ff0000", size: 2 });
  expect(lifeStep(1000, 1000)).toBe(0);
  expect(lifeStep(1000, 1)).toBe(LIFE_STEPS - 1);
});

test("with no end set it stays as it is", () => {
  expect(changesOverLife({ color: "#ffffff", color_end: null, size: 12, size_end: 0 })).toBe(false);
  expect(lookAt({ color: "#ffffff", size: 12 }, 7)).toEqual({ color: "#ffffff", size: 12 });
});

test("colors mix, and one that is a name changes half way", () => {
  expect(mixColor("#000", "#ffffff", 0.5)).toBe("#808080");
  expect(mixColor("orange", "#ff0000", 0.4)).toBe("orange");
  expect(mixColor("orange", "#ff0000", 0.6)).toBe("#ff0000");
});

test("a flame wavers within what it is given, never at once, and not with its neighbor", () => {
  let last = flickerAt(3, 0, 0.4);
  let apart = 0;
  for (let t = 1 / 60; t < 60; t += 1 / 60) {
    const now = flickerAt(3, t, 0.4);
    expect(now.level).toBeGreaterThanOrEqual(0.6 - 1e-9);
    expect(now.level).toBeLessThanOrEqual(1 + 1e-9);
    expect(Math.abs(now.x)).toBeLessThanOrEqual(0.4 + 1e-9);
    // No blink: a frame changes it by little.
    expect(Math.abs(now.level - last.level)).toBeLessThan(0.04);
    apart = Math.max(apart, Math.abs(now.level - flickerAt(4, t, 0.4).level));
    last = now;
  }
  expect(apart).toBeGreaterThan(0.1);
  const still = flickerAt(3, 5, 0);
  expect([still.level, Math.abs(still.x), Math.abs(still.y)]).toEqual([1, 0, 0]);
});

test("a flame leans at its tip and stands at its foot", () => {
  expect(swayOf({ x: 1 }, 10, 1000, 1000)).toBe(0);
  expect(swayOf({ x: 1 }, 10, 1000, 0)).toBeCloseTo(4.5);
  expect(swayOf(null, 10, 1000, 0)).toBe(0);
});

test("a particle appears over its fade in, and fades away at the end", () => {
  expect(shownAt(1000, 1000)).toBe(0);
  expect(shownAt(1000, 800)).toBeCloseTo(0.5);
  expect(shownAt(1000, 500)).toBe(1);
  expect(shownAt(1000, 200)).toBeCloseTo(0.5);
  expect(shownAt(1000, 1000, 0)).toBe(1);
  expect(shownAt(1000, 950, 0.1)).toBeCloseTo(0.5);
  expect(shownAt(1000, 0, 1)).toBe(0);
});

test("a hovering particle floats as far up as down, comes back after its hover time, and one without it is still", () => {
  const halo = { hover: 1.5, hover_time: 4 };
  expect([0, 1, 2, 3, 4].map((at) => Math.round(hoverAt(halo, at) * 100) / 100 + 0)).toEqual([0, 1.5, 0, -1.5, 0]);
  expect(hoverAt({ hover: 0, hover_time: 4 }, 1)).toBe(0);
  expect(hoverAt({}, 1)).toBe(0);
  expect(hoverAt({ hover: 1 }, 1)).toBeCloseTo(1);
});

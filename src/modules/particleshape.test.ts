import { expect, test } from "bun:test";
import { drawStar, ringPixels, ringShade, shapeOf, type Ring } from "../webserver/public/js/core/particleshape";
import { startWithin } from "../webserver/public/js/core/particlespread";

test("a particle is a star or a ring only when it says so", () => {
  expect(["star", "ring", "round", "bogus", undefined, null].map(shapeOf)).toEqual(["star", "ring", "round", "round", "round", "round"]);
});

test("a star has four points at its radius and a thin waist between them", () => {
  const points: number[] = [];
  const at = (x: number, y: number) => { points.push(Math.hypot(x - 10, y - 10)); };
  const ctx = { fillStyle: "", beginPath() {}, closePath() {}, fill() {}, moveTo: at, lineTo: at };
  drawStar(ctx as unknown as CanvasRenderingContext2D, 10, 8, "#ffffff");
  expect(points).toHaveLength(8);
  for (let i = 0; i < 8; i += 2) {
    expect(points[i]).toBeCloseTo(8);
    expect(points[i + 1]).toBeLessThan(8 / 3);
  }
  expect(ctx.fillStyle).toBe("#ffffff");
});

const halo: Ring = { width: 22, height: 9, thickness: 2, color: [255, 216, 96], reach: 5, glow: 0.9 };
const SIZE = 36, FINER = 4;
const alphaAt = (px: Uint8ClampedArray, x: number, y: number) => px[(Math.floor((y + SIZE / 2) * FINER) * SIZE * FINER + Math.floor((x + SIZE / 2) * FINER)) * 4 + 3];

test("a ring has no gap all the way round, is open in the middle and ends where its glow does", () => {
  const px = ringPixels(halo, SIZE, FINER);
  for (let degrees = 0; degrees < 360; degrees += 2) {
    const angle = (degrees * Math.PI) / 180;
    let most = 0;
    for (let share = 0.6; share <= 1; share += 0.01) most = Math.max(most, alphaAt(px, Math.cos(angle) * 11 * share, Math.sin(angle) * 4.5 * share));
    expect(most).toBeGreaterThan(170);
  }
  expect(alphaAt(px, 0, 0)).toBeLessThan(90);
  expect(alphaAt(px, 0, 17)).toBe(0);
  expect(alphaAt(ringPixels({ ...halo, reach: 0, glow: 0 }, SIZE, FINER), 0, 0)).toBe(0);
});

test("a tilted ring is deeper at the back and lighter in front, and a flat circle is one color", () => {
  const sum = (at: number, tilt: number) => ringShade(halo.color, tilt, at).reduce((a, b) => a + b);
  expect(sum(0, 0.6)).toBeLessThan(sum(0.5, 0.6));
  expect(sum(1, 0.6)).toBeGreaterThan(sum(0.5, 0.6));
  expect(sum(0, 0)).toBe(sum(1, 0));
});

test("a ring stays in the middle of its spread", () => {
  expect(startWithin({ shape: "ring", ring: true, spread: { x: 22, y: 9 } })).toEqual({ x: 0, y: 0 });
});

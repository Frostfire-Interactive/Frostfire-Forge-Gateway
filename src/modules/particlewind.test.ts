import { describe, expect, test } from "bun:test";
import { WIND_PX_PER_MPH, carryByWind, resetWind, windTarget, type WindCarried } from "../webserver/public/js/core/particlewind.ts";

const particle = (seed: number): WindCarried => {
  const p: WindCarried = { localposition: { x: 0, y: 0 } };
  resetWind(p, () => seed);
  return p;
};

/** Where a particle is after `seconds` of `mph` wind blowing right, from time `start`, a frame at a time. */
function path(seed: number, mph: number, seconds: number, start = 0, gust = 0): Array<{ x: number; y: number }> {
  const p = particle(seed);
  const points = [{ x: 0, y: 0 }];
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    carryByWind(p, mph, "right", gust, dt, start + t);
    points.push({ ...p.localposition });
  }
  return points;
}

describe("particle wind", () => {
  test("still air, or a wind with no direction, carries nothing", () => {
    expect(path(0.5, 0, 2).at(-1)).toEqual({ x: 0, y: 0 });
    const p = particle(0.5);
    carryByWind(p, 25, "none", 0, 1, 0);
    expect(p.localposition).toEqual({ x: 0, y: 0 });
  });

  test("carries a particle downwind at about the wind's speed, the way it blows", () => {
    const right = path(0.5, 20, 6).at(-1)!;
    // 20 mph is 10 px/s; it takes a moment to catch the wind
    expect(right.x).toBeGreaterThan(20 * WIND_PX_PER_MPH * 6 * 0.6);
    expect(right.x).toBeLessThan(20 * WIND_PX_PER_MPH * 6 * 1.4);
    const p = particle(0.5);
    for (let t = 0; t < 3; t += 1 / 60) carryByWind(p, 20, "left", 0, 1 / 60, t);
    expect(p.localposition.x).toBeLessThan(0);
  });

  test("a new particle takes a moment to catch the wind: it does not leave at full speed", () => {
    const p = particle(0.5);
    carryByWind(p, 20, "right", 0, 0.1, 0);
    expect(p.windVx!).toBeLessThan(windTarget(20, "right", 0, 0.5, 0).x * 0.3);
  });

  test("a stream spreads: particles let go one after another do not follow one line", () => {
    const ends = Array.from({ length: 24 }, (_, i) => path((i * 0.618) % 1, 25, 3, i * 0.25).at(-1)!);
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    const spread = (v: number[]) => Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2)));
    // across the wind, and along it (lighter ones go farther)
    expect(spread(ends.map((e) => e.y))).toBeGreaterThan(2);
    expect(spread(ends.map((e) => e.x))).toBeGreaterThan(3);
  });

  test("a particle's path wavers instead of running straight", () => {
    const points = path(0.37, 25, 4);
    const end = points.at(-1)!;
    // the farthest it strays from the straight line between where it started and where it ended
    const len = Math.hypot(end.x, end.y);
    const off = Math.max(...points.map((p) => Math.abs(p.x * end.y - p.y * end.x) / len));
    expect(off).toBeGreaterThan(1.5);
  });

  test("smoke rising out of a chimney bends over in the wind instead of rising at one slant", () => {
    // as the game moves a particle: its own motion, then the wind
    const p: WindCarried = { localposition: { x: 0, y: 0 }, velocity: { x: 0, y: -20 } };
    resetWind(p, () => 0.5);
    const dt = 1 / 60, at: Array<{ x: number; y: number }> = [];
    for (let t = 0; t < 4; t += dt) {
      p.localposition.x += p.velocity!.x * dt;
      p.localposition.y += p.velocity!.y * dt;
      carryByWind(p, 25, "right", 0, dt, t);
      at.push({ ...p.localposition });
    }
    const slope = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(b.y - a.y) / Math.max(1e-6, b.x - a.x);
    const first = slope(at[0], at[30]), last = slope(at[at.length - 61], at[at.length - 1]);
    // it leaves rising steeply and ends carried nearly level, still rising a little
    expect(first).toBeGreaterThan(1);
    expect(last).toBeLessThan(0.5);
    expect(at[at.length - 1].y).toBeLessThan(at[at.length - 61].y);
  });

  test("in still air a particle keeps its own motion", () => {
    const p: WindCarried = { localposition: { x: 0, y: 0 }, velocity: { x: 0, y: -20 } };
    resetWind(p);
    carryByWind(p, 0, "right", 0, 1, 0);
    expect(p.velocity).toEqual({ x: 0, y: -20 });
  });

  test("a gust carries particles faster", () => {
    expect(path(0.5, 20, 4, 0, 1).at(-1)!.x).toBeGreaterThan(path(0.5, 20, 4, 0, 0).at(-1)!.x * 1.3);
  });
});

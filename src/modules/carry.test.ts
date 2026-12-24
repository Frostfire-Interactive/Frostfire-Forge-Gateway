import { beforeEach, describe, expect, test } from "bun:test";
import { Carries, FALL_MS, Glide, LEASE_MS, RAISE_MS, SQUASH_MS, dragLift, setDragLooks } from "../webserver/public/js/core/carry.ts";

beforeEach(() => setDragLooks({ lift: 14, wiggle: 9, sway: 1.5 }));

describe("a dragged player hangs from a hand", () => {
  test("raised, and only while held", () => {
    const c = new Carries();
    expect(c.pose(7, 0, 0, 0)).toBeNull();
    c.start(7, 0);
    expect(c.pose(7, 0, 0, 0)!.lift).toBeCloseTo(0, 5);
    expect(c.pose(7, 0, 0, RAISE_MS)).toMatchObject({ hand: 1, open: false });
    expect(c.pose(7, 0, 0, RAISE_MS)!.lift).toBeCloseTo(dragLift(), 5);
  });

  test("wiggles while carried about, and calms to a slow sway when held still", () => {
    const c = new Carries(), degrees = (from: number, to: number, y: (t: number) => number) => {
      const out: number[] = [];
      for (let t = from; t < to; t += 7) out.push((c.pose(7, 0, y(t), t)!.angle * 180) / Math.PI);
      return out;
    };
    const turns = (angles: number[]) => angles.filter((a, i) => i > 0 && Math.sign(a) !== Math.sign(angles[i - 1]!)).length;
    c.start(7, 0);
    const still = degrees(0, 4_000, () => 0);
    expect(Math.max(...still.map(Math.abs))).toBeLessThanOrEqual(1.5);
    expect(turns(still)).toBeLessThanOrEqual(4);
    // (up and down, so no trailing legs are in it)
    const carried = degrees(4_000, 8_000, (t) => (t - 4_000) * 0.4);
    expect(Math.max(...carried)).toBeGreaterThan(8);
    expect(Math.min(...carried)).toBeLessThan(-8);
    expect(turns(carried)).toBeGreaterThan(12);
    degrees(8_000, 10_000, () => 1_600);
    expect(Math.max(...degrees(10_000, 12_000, () => 1_600).map(Math.abs))).toBeLessThan(2);
  });

  test("the legs trail behind a moving hand", () => {
    setDragLooks({ wiggle: 0, sway: 0 });
    const c = new Carries();
    c.start(7, 0);
    for (let t = 0; t <= 600; t += 10) c.pose(7, t * 0.5, 0, t);
    expect(c.pose(7, 305, 0, 610)!.angle).toBeGreaterThan(0.3);
  });

  test("plopped down: falls, lands flat, stands as before", () => {
    const c = new Carries();
    c.start(7, 0);
    c.stop(7, 1_000);
    expect(c.has(7)).toBe(false);
    const half = c.pose(7, 0, 0, 1_000 + FALL_MS / 2)!;
    expect(half.lift).toBeGreaterThan(0);
    expect(half.lift).toBeLessThan(14);
    expect(half.open).toBe(true);
    const landed = c.pose(7, 0, 0, 1_001 + FALL_MS)!;
    expect(landed).toMatchObject({ lift: 0, angle: 0 });
    expect(landed.tall).toBeLessThan(0.75);
    expect(landed.wide).toBeGreaterThan(1.15);
    expect(c.pose(7, 0, 0, 1_000 + FALL_MS + SQUASH_MS)).toBeNull();
  });

  test("one not heard of in time is let go, a word keeps them held", () => {
    const c = new Carries();
    c.start(7, 0);
    c.start(7, 5_000);
    expect(c.lapsed(LEASE_MS + 1)).toEqual([]);
    expect(c.lapsed(5_001 + LEASE_MS)).toEqual(["7"]);
  });
});

describe("a dragged player glides, over any distance", () => {
  /** Points 50 ms apart of a drag, drawn at 144 Hz: the drawn points. */
  const drawn = (points: number[]): number[] => {
    const g = new Glide(), out: number[] = [];
    for (let t = 0; t < points.length * 50 + 600; t += 1000 / 144) {
      const to = points[Math.min(points.length - 1, Math.floor(t / 50))]!;
      out.push(g.follow(7, { x: 0, y: 0 }, { x: to, y: 0 }, t).x);
    }
    return out;
  };

  test("a far step is crossed, not jumped, and never overshot", () => {
    const xs = drawn([0, 900]);
    const steps = xs.map((x, i) => x - (xs[i - 1] ?? 0));
    expect(Math.max(...steps)).toBeLessThan(900 * 0.08);
    expect(Math.min(...steps)).toBeGreaterThan(-0.001);
    expect(xs.at(-1)!).toBeCloseTo(900, 0);
  });

  test("an even drag of 20 points a second is drawn at an even pace", () => {
    const xs = drawn(Array.from({ length: 30 }, (_, i) => i * 60));
    const steps = xs.slice(80, 200).map((x, i, all) => x - (all[i - 1] ?? x)).slice(1);
    const mean = steps.reduce((a, b) => a + b, 0) / steps.length;
    expect(Math.min(...steps)).toBeGreaterThan(mean * 0.7);
    expect(Math.max(...steps)).toBeLessThan(mean * 1.3);
  });

  test("let go on the way: the rest is eased out, then they are drawn where they are", () => {
    const g = new Glide();
    g.follow(7, { x: 0, y: 0 }, { x: 500, y: 0 }, 0);
    const from = g.follow(7, { x: 0, y: 0 }, { x: 500, y: 0 }, 30).x;
    expect(g.settle(7, { x: 500, y: 0 }, 40)!.x).toBeCloseTo(from, 5);
    expect(g.settle(7, { x: 500, y: 0 }, 110)!.x).toBeGreaterThan(from);
    expect(g.settle(7, { x: 500, y: 0 }, 1_500)).toBeNull();
    expect(g.settle(7, { x: 500, y: 0 }, 1_501)).toBeNull();
  });
});

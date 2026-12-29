import { expect, test } from "bun:test";
import { leaveTrail, shareTrails, type Flight } from "../webserver/public/js/core/projectiletrail.ts";

const spark = { name: "Spark", amount: 2, lifetime: 500 };
const flight = (from: string): Flight => ({ from, startX: 0, startY: 0, currentX: 0, currentY: 0, particles: [spark] });

/** How many it leaves in a second at `fps`, flying 300 px. */
function left(one: Flight, fps: number): number {
  for (let i = 1; i <= fps; i++) { one.currentX = (300 * i) / fps; leaveTrail(one, 1 / fps); }
  return one.particleArrays!.Spark!.length;
}

test("the trails of others share the most there may be, and the player's own is whole", () => {
  const all = [flight("me"), ...Array.from({ length: 40 }, (_, i) => flight(`other ${i}`))];
  shareTrails(all, "me", 1200);
  // (60 are out of each: 2400 of the forty others)
  expect(all[0]!.share).toBe(1);
  expect(all[1]!.share).toBeCloseTo(0.5);
  shareTrails(all, "me", 0);
  expect(all[1]!.share).toBe(1);
});

test("a trail is as full at any frame rate, and a share of it is that share", () => {
  for (const fps of [30, 60, 144]) expect(Math.abs(left(flight("a"), fps) - 122)).toBeLessThanOrEqual(2);
  for (const fps of [30, 144]) expect(Math.abs(left({ ...flight("b"), share: 0.25 }, fps) - 30)).toBeLessThanOrEqual(2);
});

test("a thinned trail still reaches along the whole way", () => {
  const one = { ...flight("a"), share: 0.2 };
  left(one, 144);
  const at = one.particleArrays!.Spark!.map((p) => p.worldX).sort((a, b) => a - b);
  for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeLessThan(300 / at.length * 2.5);
  expect(at.at(-1)! - at[0]!).toBeGreaterThan(250);
});

test("one that comes into sight leaves its trail from there on, not from where it was thrown", () => {
  const one = flight("a");
  for (const x of [100, 200, 300]) { one.currentX = x; leaveTrail(one, 1 / 60, false); }
  one.currentX = 310;
  leaveTrail(one, 1 / 60, true);
  for (const p of one.particleArrays!.Spark!) expect(p.worldX).toBeGreaterThanOrEqual(300);
});

test("what steadily shines on a spell is its head, and leaves nothing behind", () => {
  const flight: Flight = { startX: 0, startY: 0, currentX: 0, currentY: 0, particles: [{ name: "head", static_light: true, amount: 1, interval: 1, lifetime: 500 }, { name: "tail", amount: 1, interval: 1, lifetime: 500 }] as any };
  for (let i = 1; i <= 10; i++) { flight.currentX = i * 5; leaveTrail(flight, 1 / 60); }
  expect(flight.particleArrays?.head ?? []).toHaveLength(0);
  expect(flight.particleArrays!.tail!.length).toBeGreaterThan(0);
  expect(Math.abs(flight.behind!)).toBeCloseTo(Math.PI);
});

test("a trail that winds is two strands that cross, and a longer interval leaves fewer", () => {
  const of = (over: object): Flight => ({ ...flight("a"), particles: [{ ...spark, ...over }] });
  const one = of({ weave: 6 });
  left(one, 60);
  const ys = one.particleArrays!.Spark!.map((p) => p.worldY);
  expect(Math.max(...ys)).toBeGreaterThan(4);
  expect(Math.min(...ys)).toBeLessThan(-4);
  expect(Math.max(...ys.map(Math.abs))).toBeLessThanOrEqual(6.001);
  expect(Math.abs(left(of({ interval: 4 }), 144) - 30)).toBeLessThanOrEqual(2);
});

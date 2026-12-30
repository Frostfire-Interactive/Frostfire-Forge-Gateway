import { beforeEach, expect, test } from "bun:test";
import { extraDelay, noteBatch, positionAt, resetMovementClock, setServerTickRate, stepSpacing, type ExtraDelay, type MoveSample } from "../webserver/public/js/core/movementsmoothing.ts";

/** Someone who walks at 160 px a second, sent every `every` ms. */
const walk = (every: number, until: number, from = Math.max(0, until - every * 7)): MoveSample[] => {
  const steps: MoveSample[] = [];
  for (let t = Math.ceil(from / every) * every; t <= until; t += every) steps.push({ t, x: t * 0.16, y: 0 });
  return steps;
};

beforeEach(() => {
  resetMovementClock();
  setServerTickRate(30);
  for (let t = 0; t <= 2000; t += 1000 / 30) noteBatch(t);
});

test("the usual time between steps is not that of one lost packet, and is not known of one who stands", () => {
  expect(stepSpacing(walk(100, 1000))).toBeCloseTo(100);
  const lost = walk(1000 / 30, 1000);
  lost.splice(3, 1);
  expect(stepSpacing(lost)).toBeCloseTo(1000 / 30);
  expect(stepSpacing([{ t: 0, x: 5, y: 5 }, { t: 33, x: 5, y: 5 }, { t: 66, x: 5, y: 5 }])).toBeNull();
});

/** The longest time in which someone sent every `every` ms is drawn standing though they walk, and the most they go in one frame. */
function drawn(every: number, late: boolean): { stood: number; most: number } {
  const extra: ExtraDelay = { ms: 0, goal: 0, at: 0 };
  let last: number | null = null, stands = 0, stood = 0, most = 0;
  for (let now = 100; now < 4000; now += 1000 / 144) {
    const samples = walk(every, now), behind = late ? extraDelay(extra, samples, now) : 0;
    const x = positionAt(samples, now - 45 - behind)?.x ?? 0;
    // (once it has settled)
    if (now > 1500 && last !== null) {
      stands = x - last < 0.01 ? stands + 1000 / 144 : 0;
      stood = Math.max(stood, stands);
      most = Math.max(most, x - last);
    }
    last = x;
  }
  return { stood, most };
}

test("someone far away, sent every third step, walks as evenly as one nearby", () => {
  expect(drawn(100, false).stood).toBeGreaterThan(40);
  const far = drawn(100, true);
  expect(far.stood).toBe(0);
  expect(far.most).toBeLessThan((160 / 144) * 1.1);
});

test("one nearby is drawn no later than before", () => {
  const extra: ExtraDelay = { ms: 0, goal: 0, at: 0 };
  for (let now = 100; now < 2000; now += 7) expect(extraDelay(extra, walk(1000 / 30, now), now)).toBe(0);
});

test("one who comes nearer is caught up with bit by bit, never at a jump", () => {
  const extra: ExtraDelay = { ms: 67, goal: 67, at: 1000 };
  let before = 67;
  for (let now = 1007; now < 1500; now += 7) {
    const ms = extraDelay(extra, walk(1000 / 30, now), now);
    expect(before - ms).toBeLessThanOrEqual(7 * 0.2 + 1e-9);
    before = ms;
  }
  expect(before).toBe(0);
});

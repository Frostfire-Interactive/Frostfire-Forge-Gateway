import { describe, expect, test } from "bun:test";
import { flashEnd, flashLevel, flashPulses, stormSwell, thunderFor, THUNDER_FAR } from "../webserver/public/js/core/storm.ts";

/** A repeatable random, so a test sees the same bolt every run. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

describe("stormSwell", () => {
  test("stays between 0 and 1 and reaches both lulls and squalls over a while", () => {
    let low = 1, high = 0;
    for (let t = 0; t < 3600; t += 0.5) {
      const s = stormSwell(t);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(1);
      low = Math.min(low, s);
      high = Math.max(high, s);
    }
    expect(low).toBeLessThan(0.15);
    expect(high).toBeGreaterThan(0.85);
  });

  test("changes slowly: no jump within a frame", () => {
    for (let t = 0; t < 600; t += 1 / 60) expect(Math.abs(stormSwell(t + 1 / 60) - stormSwell(t))).toBeLessThan(0.01);
  });
});

describe("flash", () => {
  test("a strike is a first stroke and one to three return strokes, each later and no brighter", () => {
    for (let seed = 1; seed < 50; seed++) {
      const pulses = flashPulses(1000, 1, false, seeded(seed));
      expect(pulses.length).toBeGreaterThanOrEqual(2);
      expect(pulses.length).toBeLessThanOrEqual(4);
      for (let i = 1; i < pulses.length; i++) {
        expect(pulses[i].at).toBeGreaterThan(pulses[i - 1].at);
        expect(pulses[i].peak).toBeLessThanOrEqual(1);
      }
    }
  });

  test("a far flash is one slow glow", () => {
    const [pulse, ...rest] = flashPulses(0, 0.4, true, seeded(3));
    expect(rest).toHaveLength(0);
    expect(pulse.peak).toBe(0.4);
    expect(pulse.decay).toBeGreaterThan(100);
  });

  test("is dark before it lights, full at a stroke, and gone by its end", () => {
    const pulses = flashPulses(1000, 1, false, seeded(5));
    expect(flashLevel(pulses, 999)).toBe(0);
    expect(flashLevel(pulses, 1000)).toBe(1);
    expect(flashLevel(pulses, flashEnd(pulses))).toBeLessThan(0.01);
  });

  test("flickers: it dims between strokes and lights again at the next", () => {
    const pulses = flashPulses(0, 1, false, seeded(9));
    const second = pulses[1];
    expect(flashLevel(pulses, second.at - 1)).toBeLessThan(flashLevel(pulses, second.at));
  });
});

describe("thunderFor", () => {
  test("a strike close by thunders at once and loud; a far one later and quieter", () => {
    const near = thunderFor(0), far = thunderFor(THUNDER_FAR);
    expect(near.delay).toBeLessThan(0.3);
    expect(near.volume).toBe(1);
    expect(far.delay).toBeGreaterThan(near.delay);
    expect(far.volume).toBeCloseTo(0.4, 5);
    expect(thunderFor(1e9).delay).toBe(4);
  });
});

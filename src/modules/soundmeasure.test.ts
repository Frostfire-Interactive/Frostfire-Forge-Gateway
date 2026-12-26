import { describe, expect, test } from "bun:test";
import { measure, turn } from "../webserver/public/js/core/soundmeasure.ts";

/** Silence, a tone, silence. */
const tone = (length: number, from: number, to: number, high = 0.5) => Float32Array.from({ length }, (_, i) => (i >= from && i < to ? (i % 2 ? -high : high) : 0));

describe("a sound's loudness and its ends", () => {
  test("over all its channels", async () => {
    const got = await measure([tone(1000, 100, 900, 0.5), tone(1000, 50, 800, 0.25)]);
    expect(got.peak).toBe(0.5);
    expect([got.first, got.last]).toEqual([50, 899]);
    expect(got.rms).toBeCloseTo(Math.sqrt((800 * 0.25 + 750 * 0.0625) / 2000), 6);
  });

  test("a sound of silence has no ends", async () => {
    const got = await measure([new Float32Array(100)]);
    expect([got.peak, got.rms]).toEqual([0, 0]);
    expect(got.last).toBeLessThan(got.first);
  });

  test("a long one is read a little at a time", async () => {
    let now = 0, pauses = 0;
    // (each look at the clock finds it a millisecond later: a pause is due after every second block)
    const got = await measure([tone(1 << 20, 10, 1 << 19)], async () => void pauses++, () => now++);
    expect(pauses).toBeGreaterThan(4);
    expect([got.first, got.last]).toEqual([10, (1 << 19) - 1]);
  });

  test("between two parts the frame comes first", async () => {
    const asked: unknown[] = [];
    await turn({ yield: () => { throw new Error("goes on before the frame"); }, postTask: async (_: unknown, how: unknown) => void asked.push(how) });
    expect(asked).toEqual([{ priority: "background" }]);
    // (a browser without it)
    await turn({});
  });

  test("a short one is done without waiting", async () => {
    let pauses = 0;
    await measure([tone(1000, 0, 1000)], async () => void pauses++, () => 0);
    expect(pauses).toBe(0);
  });
});

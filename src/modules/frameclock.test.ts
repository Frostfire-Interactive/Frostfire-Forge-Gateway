import { describe, expect, test } from "bun:test";
import { EvenFrames, frameTime } from "../webserver/public/js/core/frameclock.ts";

const text = async (file: string) => (await Bun.file(new URL(`../webserver/public/js/core/${file}`, import.meta.url)).text()).split(String.fromCharCode(13)).join("");

describe("the time a frame is drawn for", () => {
  test("a frame whose code starts late still walks one frame's step", () => {
    // As measured at 144 Hz: the frames come evenly, their code starts 2 to 17 ms after them.
    const lag = [1.8, 1.8, 16.7, 7.2, 2.8, 1.8], every = 1000 / 144;
    let last = 1000;
    const steps = lag.map((late, i) => {
      const stamp = 1000 + (i + 1) * every, now = frameTime(stamp, stamp + late, last), step = now - last;
      last = now;
      return step;
    });
    for (const step of steps) expect(step).toBeCloseTo(every, 6);
  });

  test("never goes back: a frame the page drew itself may be newer than the browser's next one", () => {
    expect(frameTime(1000, 1002, 1001)).toBe(1001);
  });

  test("takes the clock when there is no frame time, or one from a long stall or from later than now", () => {
    expect(frameTime(undefined, 500, 400)).toBe(500);
    expect(frameTime(Number.NaN, 500, 400)).toBe(500);
    expect(frameTime(200, 500, 100)).toBe(500);
    expect(frameTime(501, 500, 400)).toBe(500);
  });

  // Safari's times for frames that the screen shows every `every` ms: when it began on each (up to 4 ms late), in whole ms.
  const rough = (every: number, count: number, missed: number[] = []) => {
    let seed = 7, frame = 0;
    const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: count }, (_, i) => {
      frame += missed.includes(i) ? 2 : 1;
      return { stamp: Math.floor(1000 + frame * every + noise() * 4), frame };
    });
  };
  const stepsOf = (frames: { stamp: number; frame: number }[], even: EvenFrames | null) => {
    let last = 0;
    return frames.map(({ stamp }) => {
      const now = frameTime(stamp, stamp, last, even), step = now - last;
      last = now;
      return step;
    });
  };
  const worst = (steps: number[], right: number) => Math.max(...steps.map((step) => Math.abs(step - right)));

  test.each([60, 120, 30])("Safari's rough times are made even again at %i Hz", (rate) => {
    const every = 1000 / rate, frames = rough(every, 600);
    expect(worst(stepsOf(frames, null).slice(120), every)).toBeGreaterThan(2);
    expect(worst(stepsOf(frames, new EvenFrames()).slice(120), every)).toBeLessThan(0.6);
  });

  test("a frame that was missed is walked too, and the time never drifts off", () => {
    const every = 1000 / 60, frames = rough(every, 1200, [300, 301, 700]), even = new EvenFrames();
    const steps = stepsOf(frames, even), at = steps.reduce((sum, step) => sum + step, 0);
    for (const i of [300, 301, 700]) expect(steps[i]!).toBeCloseTo(every * 2, 0);
    expect(Math.abs(at - (1000 + frames.at(-1)!.frame * every))).toBeLessThan(4);
  });

  test("a phone that is late for every other frame, or every third, is still walked in whole refreshes", () => {
    const every = 1000 / 60;
    for (const late of [2, 3]) {
      const missed = Array.from({ length: 600 }, (_, i) => i).filter((i) => i % late === 0), frames = rough(every, 600, missed), even = new EvenFrames();
      const steps = stepsOf(frames, even).slice(120);
      expect(Math.max(...steps.map((step) => Math.abs(step - Math.round(step / every) * every)))).toBeLessThan(0.8);
      expect(even.every).toBeCloseTo(every, 6);
    }
  });

  test("a rate that changes, and a pause, are followed", () => {
    const even = new EvenFrames(), slow = rough(1000 / 60, 200), fast = rough(1000 / 120, 200).map((f) => ({ ...f, stamp: f.stamp + 3400 }));
    const steps = stepsOf([...slow, ...fast], even);
    expect(worst(steps.slice(-100), 1000 / 120)).toBeLessThan(0.6);
    const later = 20_000;
    expect(frameTime(later, later, 0, even)).toBe(later);
  });

  test("the world is stepped by it", async () => {
    const renderer = await text("renderer.ts");
    expect(renderer).toContain("requestAnimationFrame((stamp) => {");
    expect(renderer).toContain("animationLoop(stamp);");
    expect(renderer).toContain("const now = frameTime(stamp, performance.now(), lastRafTime, evenFrames);");
    expect(renderer).toContain("stepNpcWalk(npc, now);");
    // whether the browser still gives frames is asked of the clock, not of the frame's time
    expect(renderer).toContain("animationFrameAt = performance.now();");
  });
});

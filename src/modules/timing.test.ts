import { describe, expect, test } from "bun:test";
import { barKey, endMark, markerAt, missesLeft, NO_TRIAL, tried } from "../webserver/public/js/core/timing";

describe("the timing bar", () => {
  test("the marker is where the server takes it to be", () => {
    expect([0, 600, 1200, 1800, 2400, 3000].map((ms) => markerAt(ms, 1200))).toEqual([0, 0.5, 1, 0.5, 0, 0.5]);
    expect(markerAt(300, 1200)).toBeCloseTo(0.25);
    expect(markerAt(1500, 1200)).toBeCloseTo(0.75);
  });

  test("says how many misses are left", () => {
    expect([2, 1, 0].map(missesLeft)).toEqual(["2 misses left", "1 miss left", "No misses left"]);
  });

  test("shows at its end a hit or a miss that ended it, and nothing when it was broken off", () => {
    expect(endMark({ ok: true, last: "hit" }, 1)).toBe("hit");
    expect(endMark({ ok: false, last: "miss" }, 0)).toBe("miss");
    // an earlier miss, with more allowed: the player walked away
    expect(endMark({ ok: false, last: "miss" }, 1)).toBeNull();
    expect(endMark({ ok: false, last: "hit" }, 0)).toBeNull();
    expect(endMark({ ok: false, last: null }, 0)).toBeNull();
  });

  test("the interact key is the bar's while it is open, and the release of a press that closed it too", () => {
    let open = false;
    const key = barKey(() => open);
    expect([key.down(), key.up()]).toEqual([false, false]);
    open = true;
    expect(key.down()).toBe(true);
    open = false;
    expect(key.up()).toBe(true);
    expect([key.down(), key.up()]).toEqual([false, false]);
    // held down as the bar opened: its release loots nothing
    expect(key.down()).toBe(false);
    open = true;
    expect(key.up()).toBe(true);
    // a release that was never seen is not waited for
    expect(key.down()).toBe(true);
    open = false;
    expect([key.down(), key.up()]).toEqual([false, false]);
  });
});

test("a bar tried in the editor ends at the hits needed, or at one miss too many", () => {
  const play = (presses: boolean[], need: number, misses: number) => presses.reduce((trial, inside) => tried(trial, inside, need, misses), NO_TRIAL);
  expect(play([true, false], 3, 1)).toEqual({ state: "on", hits: 1, missed: 1 });
  expect(play([true, false, true, true], 3, 1).state).toBe("hit");
  expect(play([true, false, false], 3, 1).state).toBe("miss");
  expect(play([false], 1, 0).state).toBe("miss");
});

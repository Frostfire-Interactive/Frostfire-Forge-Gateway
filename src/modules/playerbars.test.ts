import { describe, expect, test } from "bun:test";
import { showsPlayerBars } from "../webserver/public/js/core/playerbars.ts";

const full = { health: 100, total_max_health: 100 };

describe("another player's bars over the head", () => {
  test("show when targeted, in combat or below full health", () => {
    expect(showsPlayerBars({ targeted: true, stats: full }, false)).toBe(true);
    expect(showsPlayerBars({ combat: true, stats: full }, false)).toBe(true);
    expect(showsPlayerBars({ stats: { health: 99, total_max_health: 100 } }, false)).toBe(true);
    expect(showsPlayerBars({ stats: { health: 40, max_health: 50 } }, false)).toBe(true);
  });

  test("hidden for a healthy player out of combat, or with no stats", () => {
    expect(showsPlayerBars({ stats: full }, false)).toBe(false);
    expect(showsPlayerBars({ stats: null }, false)).toBe(false);
    expect(showsPlayerBars({}, false)).toBe(false);
  });

  test("never for the player's own character: the HUD shows those", () => {
    expect(showsPlayerBars({ targeted: true, combat: true, stats: { health: 1, total_max_health: 100 } }, true)).toBe(false);
  });
});

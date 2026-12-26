import { describe, expect, test } from "bun:test";
import { MAX_FRAME_EFFECTS, frameEffects } from "../webserver/public/js/core/frameeffects.ts";

const icon = (e: any) => `icon:${e.spell}`;

describe("buffs and debuffs under a targeted player's frame", () => {
  test("only running debuffs, not buffs or visual effects, soonest to end first", () => {
    const now = 10_000;
    const out = frameEffects([
      { spell: "frost_bolt", isDebuff: true, endTime: now + 4500, stacks: 2 },
      { spell: "renew", isDebuff: false, endTime: now + 9000 },
      { spell: "glow", isDebuff: true, isVisual: true, endTime: now + 9000 },
      { spell: "curse", isDebuff: true, endTime: now + 1200 },
      { spell: "old", isDebuff: true, endTime: now - 1 },
    ], true, now, icon);
    expect(out.map(({ effect: _effect, ...shown }) => shown)).toEqual([
      { id: "curse", spell: "curse", icon: "icon:curse", stacks: 1, seconds: 2 },
      { id: "frost_bolt", spell: "frost_bolt", icon: "icon:frost_bolt", stacks: 2, seconds: 5 },
    ]);
    // The tooltip reads the effect as the server sent it.
    expect(out[1].effect.stacks).toBe(2);
  });

  test("the buffs by themselves, those that never end last", () => {
    const out = frameEffects([
      { spell: "form", endTime: Infinity },
      { spell: "renew", isDebuff: false, endTime: 9000 },
      { spell: "curse", isDebuff: true, endTime: 5000 },
      { spell: "glow", isVisual: true, endTime: 5000 },
    ], false, 0, icon);
    expect(out.map((e) => [e.spell, e.seconds])).toEqual([["renew", 9], ["form", Infinity]]);
  });

  test("one icon per effect id, so two of the same spell stay apart", () => {
    const out = frameEffects([
      { id: "dot:a", spell: "poison", isDebuff: true, endTime: 3000 },
      { id: "dot:b", spell: "poison", isDebuff: true, endTime: 4000 },
    ], true, 0, icon);
    expect(out.map((d) => d.id)).toEqual(["dot:a", "dot:b"]);
  });

  test("at most ten, and nothing without a list", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ spell: `s${i}`, isDebuff: true, endTime: 5000 + i }));
    expect(frameEffects(many, true, 0, icon)).toHaveLength(MAX_FRAME_EFFECTS);
    expect(frameEffects(undefined, true, 0, icon)).toEqual([]);
  });
});

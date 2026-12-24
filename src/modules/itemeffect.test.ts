import { describe, expect, test } from "bun:test";
import { effectText, lengthWords } from "../webserver/public/js/core/itemeffect";

describe("the effect of a consumable in words", () => {
  test("its stats and how long they last", () => {
    expect(effectText({ type: "consumable", effect_seconds: 1800, stat_damage: 12 })).toBe("+12 Damage for 30 minutes");
    expect(effectText({ type: "consumable", effect_seconds: "90", stat_damage: 12, stat_critical_chance: 2, stat_armor: -1 })).toBe("+12 Damage, -1% Armor and +2% Critical Chance for 1 minute 30 seconds");
  });

  test("nothing for an item that gives none", () => {
    expect(effectText({ type: "consumable", effect_seconds: 0, stat_damage: 12 })).toBeNull();
    expect(effectText({ type: "consumable", effect_seconds: 60 })).toBeNull();
    expect(effectText({ type: "equipment", effect_seconds: 60, stat_damage: 12 })).toBeNull();
    expect(effectText(null)).toBeNull();
  });

  test("a length is said in the units it has", () => {
    expect([3600, 5400, 60, 45].map(lengthWords)).toEqual(["1 hour", "1 hour 30 minutes", "1 minute", "45 seconds"]);
  });
});

// The map editor's Activities tab and the rule sets of a zone: which tiles are marked for what, in words, and what a save sends.
import { describe, expect, test } from "bun:test";
import { goneRules, markChange, markKey, markOf, marksOf, markWords, openView, ruleChoices, sameMark, tileActivities, withoutGone, withZoneRule, zoneRule, type MarkData } from "../webserver/public/js/core/activitytiles";
import { buildSaveZones, checkZoneEdit, fitZoneEdit, moveZone } from "../webserver/public/js/core/tileeditorzones";

const FISHING = 2, PANNING = 6;
const data: MarkData = {
  marks: [
    { tileset: "water", id: 1, activity: FISHING, rule: 3, zones: true },
    { tileset: "water", id: 1, activity: PANNING, rule: 7, zones: false },
    { tileset: "water", id: 2, activity: FISHING, rule: null, zones: true },
    { tileset: "water", id: 4, activity: FISHING, rule: 3, zones: true },
    { tileset: "lava", id: 4, activity: FISHING, rule: 5, zones: true },
  ],
  activities: [{ id: FISHING, name: "Fishing" }, { id: PANNING, name: "Panning" }],
  rules: [
    { id: 3, name: "Lake", activity: FISHING, profession: "Fishing", gives: "Trout 60 %, Boot 40 %", tools: "Rod" },
    { id: 5, name: "Sea", activity: FISHING, profession: null, gives: "", tools: "" },
    { id: 8, name: "Gold", activity: PANNING, profession: "Mining", gives: "Gold 5 %", tools: "Pan or Sieve" },
    { id: 9, name: "Lake", activity: FISHING, profession: "Angling", gives: "Eel 10 %", tools: "Rod" },
  ],
  grounds: { "12": 5 },
};
const square = (x: number, y: number, size: number) => [[[x, y], [x + size, y], [x + size, y + size], [x, y + size]]];
const zone = (over: Record<string, any> = {}): any => ({ name: "Harbor", bbox: { x: 2, y: 2, w: 4, h: 4 }, outline: square(2, 2, 4), ...over });

describe("marked tiles", () => {
  test("those of one activity are told apart from another's on the same tile", () => {
    expect(markOf(data, FISHING, "water", 1)).toEqual({ rule: 3, zones: true });
    expect(markOf(data, PANNING, "water", 1)).toEqual({ rule: 7, zones: false });
    expect(markOf(data, PANNING, "water", 2)).toBeNull();
    expect([...marksOf(data, FISHING, "water").keys()]).toEqual([1, 2, 4]);
  });

  test("what the picked ones have in common is found", () => {
    expect(sameMark(data, FISHING, "water", [1, 4])).toEqual({ rule: 3, zones: true });
    expect(sameMark(data, FISHING, "water", [1, 2])).toBeNull();
    expect(sameMark(data, FISHING, "water", [1, 9])).toBeNull();
    expect(sameMark(data, FISHING, "water", [8, 9])).toBe("none");
    expect(sameMark(data, FISHING, "water", [])).toBe("none");
    expect(markKey({ rule: 3, zones: true })).not.toBe(markKey({ rule: 3, zones: false }));
  });

  test("are said in words", () => {
    expect(markWords({ rule: 3, zones: true }, data)).toBe("Lake · Trout 60 %, Boot 40 % · with Rod");
    expect(markWords({ rule: 3, zones: false }, data)).toBe("Lake · Trout 60 %, Boot 40 % · with Rod · the same in every zone");
    expect(markWords({ rule: 5, zones: true }, data)).toBe("Sea · gives nothing · no tool of its own");
    expect(markWords({ rule: null, zones: true }, data)).toBe("only in zones with a rule set");
    expect(markWords({ rule: 7, zones: true }, data)).toBe("Gone (7)");
    expect(markWords(null, data)).toBe("not marked");
  });

  test("a change sends the mark, or none to take it off", () => {
    expect(markChange("water", [1, 2], FISHING, { rule: 3, zones: true })).toEqual({ tileset: "water", ids: [1, 2], activity: FISHING, mark: { rule: 3, zones: true } });
    // a tile with no rule set of its own is one that zones decide
    expect(markChange("water", [1], FISHING, { rule: null, zones: false })).toEqual({ tileset: "water", ids: [1], activity: FISHING, mark: { rule: null, zones: true } });
    expect(markChange("water", [1], FISHING, null)).toEqual({ tileset: "water", ids: [1], activity: FISHING, mark: null });
  });

  test("the rule sets to pick from are those of the activity, told apart when two are called the same", () => {
    expect(ruleChoices(data, FISHING, null, "Only in zones")).toEqual([
      { value: "", label: "Only in zones" }, { value: "3", label: "Lake (Fishing)" }, { value: "5", label: "Sea" }, { value: "9", label: "Lake (Angling)" },
    ]);
    // the one picked now is among them even when it is gone
    expect(ruleChoices(data, PANNING, 7, "None")).toEqual([{ value: "", label: "None" }, { value: "8", label: "Gold" }, { value: "7", label: "Gone (7)" }]);
  });

  test("what is done anywhere has no tiles to mark, but zones have a rule set for it", () => {
    const both: MarkData = { ...data, activities: [...data.activities, { id: 8, name: "Meditation", where: "anywhere" }], rules: [...data.rules, { id: 12, name: "Calm", activity: 8, profession: null, gives: "", tools: "" }] };
    expect(tileActivities(both).map((one) => one.name)).toEqual(["Fishing", "Panning"]);
    expect(openView("activities", { activities: [both.activities[2]!] })).toBe("paint");
    expect(zoneRule(withZoneRule(zone(), 8, 12, both), 8, both)).toBe(12);
  });

  test("the tab that was open is opened again, but Activities only while something is done on tiles", () => {
    expect(openView("sounds", null)).toBe("sounds");
    expect(openView("activities", null)).toBe("paint");
    expect(openView("activities", { ...data, activities: [] })).toBe("paint");
    expect(openView("activities", data)).toBe("activities");
    // what the tab was called before
    expect(openView("fishing", data)).toBe("activities");
    expect(openView("gone", data)).toBe("paint");
    expect(openView(null, data)).toBe("paint");
  });
});

describe("the rule sets of a zone", () => {
  test("there is one for each activity; picking one leaves the others", () => {
    const both = withZoneRule(withZoneRule(zone({ music: "calm" }), FISHING, 3, data), PANNING, 8, data);
    expect(both).toMatchObject({ name: "Harbor", music: "calm", rules: [3, 8] });
    expect([zoneRule(both, FISHING, data), zoneRule(both, PANNING, data)]).toEqual([3, 8]);
    expect(withZoneRule(both, FISHING, 5, data).rules).toEqual([8, 5]);
    expect(withZoneRule(both, FISHING, null, data).rules).toEqual([8]);
  });

  test("the fishing ground of before is read as the rule set it became, and is gone once one is picked", () => {
    const old = zone({ fishing: 12 });
    expect(zoneRule(old, FISHING, data)).toBe(5);
    expect(zoneRule(old, PANNING, data)).toBeNull();
    const next = withZoneRule(old, PANNING, 8, data);
    expect(next.rules).toEqual([5, 8]);
    expect("fishing" in next).toBe(false);
    // none left is said too, or the old ground would count again
    expect(withZoneRule(old, FISHING, null, data)).toMatchObject({ rules: [] });
    expect(zoneRule(zone({ fishing: 99 }), FISHING, data)).toBeNull();
  });

  test("one that is gone is kept until it is taken out", () => {
    const held = zone({ rules: [77, 3] });
    expect(goneRules(held, data)).toEqual([77]);
    expect(withZoneRule(held, FISHING, 5, data).rules).toEqual([77, 5]);
    expect(withoutGone(held, data).rules).toEqual([3]);
    expect(goneRules(zone(), data)).toEqual([]);
  });

  test("they are kept when the zone is moved, reshaped or cut to its neighbor, and one save carries them", () => {
    const held = zone({ rules: [3, 8] });
    expect(moveZone(held, 1, 1, 40, 40).rules).toEqual([3, 8]);
    const fitted: any = fitZoneEdit({ Other: zone({ name: "Other", outline: square(5, 2, 4) }) }, null, held);
    expect(fitted.rules).toEqual([3, 8]);
    expect(checkZoneEdit({ Harbor: held }, "Harbor", withZoneRule(held, FISHING, 5, data), 40, 40)).toBeNull();
    expect(buildSaveZones({ Harbor: held }, true)![0]).toMatchObject({ name: "Harbor", rules: [3, 8] });
  });
});

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clampCount, makeRequest, nearestStation, offeredRows, openRequest, progressOf, recipeGroups, stationAt, stationBox } from "../webserver/public/js/core/craftingrules.ts";

// Crafting stations stand on the map as mailboxes do: drawn among the characters, clicked or walked up to, and opened
// into a window that lists the recipes the player knows there.

const core = (file: string) => readFileSync(join(import.meta.dir, "../webserver/public/js/core", file), "utf8").replace(/\r\n/g, "\n");
const stations = [{ x: 100, y: 200, station: "forge" }, { x: 400, y: 200, station: "anvil" }];
const recipe = (over: Record<string, any> = {}) => ({
  id: 1, name: "Iron Bar", station: "forge", materials: [{ item: "Iron Ore", quantity: 2 }, { item: "Coal", quantity: 1 }],
  result_item: "Iron Bar", result_quantity: 1, have: [5, 0], canMake: false,
  tools: [], missingTools: [], color: null, profession: null, required_skill: 0, craft_ms: 2000, ...over,
});

describe("where a station is", () => {
  const small = () => ({ width: 32, height: 32 });

  test("the one drawn under a click: its picture standing on its foot", () => {
    expect(stationAt(stations, small, 100, 190)?.station).toBe("forge");
    expect(stationAt(stations, small, 100, 170)?.station).toBe("forge");
    expect(stationAt(stations, small, 100, 150)).toBeNull();
    expect(stationAt(stations, small, 130, 190)).toBeNull();
    expect(stationAt(stations, small, 125, 190, 10)?.station).toBe("forge");
  });

  test("each by its own size: a 96 px one is clicked at its top, and not beside it", () => {
    const sizes = (kind: string) => (kind === "forge" ? { width: 48, height: 96 } : { width: 32, height: 32 });
    expect(stationAt(stations, sizes, 100, 110)?.station).toBe("forge");
    expect(stationAt(stations, sizes, 130, 110)).toBeNull();
    expect(stationAt(stations, sizes, 400, 110)).toBeNull();
  });

  test("of two under a click, the one standing in front", () => {
    const pair = [{ x: 100, y: 200, station: "back" }, { x: 100, y: 210, station: "front" }];
    expect(stationAt(pair, small, 100, 195)?.station).toBe("front");
  });

  test("a size is the height; the width keeps the picture's shape, and is square without one", () => {
    expect(stationBox(96, 64, 128)).toEqual({ width: 48, height: 96 });
    expect(stationBox(96, 0, 0)).toEqual({ width: 96, height: 96 });
    expect(stationBox(undefined, 32, 32)).toEqual({ width: 32, height: 32 });
  });

  test("the nearest within reach of the player", () => {
    expect(nearestStation(stations, 390, 210, 120)?.station).toBe("anvil");
    expect(nearestStation(stations, 250, 200, 120)).toBeNull();
  });

  test("opening one asks the server for its recipes", () => {
    expect(openRequest(stations[0])).toEqual({ type: "CRAFT_OPEN", data: { station: "forge" } });
  });
});

describe("the window", () => {
  test("each material with what is held of what is needed, and whether it can be made", () => {
    expect(offeredRows([recipe(), recipe({ id: 2, name: "Steel", have: [2, 1], canMake: true })])).toMatchObject([
      { id: 1, name: "Iron Bar", makes: "Iron Bar", count: 1, materials: [{ item: "Iron Ore", have: 5, need: 2, short: false }, { item: "Coal", have: 0, need: 1, short: true }], canMake: false, most: 0 },
      { id: 2, name: "Steel", makes: "Iron Bar", count: 1, materials: [{ item: "Iron Ore", have: 2, need: 2, short: false }, { item: "Coal", have: 1, need: 1, short: false }], canMake: true, most: 1 },
    ]);
  });

  test("its color, the tools it needs and those not held, its skill and how long it takes", () => {
    const [row] = offeredRows([recipe({ profession: "Blacksmithing", color: "yellow", required_skill: 50, tools: ["Hammer", "Tongs"], missingTools: ["Tongs"], craft_ms: 2500 })]);
    expect(offeredRows([recipe({ iconUrl: "/bar.png", quality: "rare" })])[0]).toMatchObject({ iconUrl: "/bar.png", quality: "rare" });
    expect(row).toMatchObject({ color: "yellow", profession: "Blacksmithing", skill: 50, seconds: 2.5, station: "forge", tools: [{ item: "Hammer", missing: false }, { item: "Tongs", missing: true }] });
  });

  test("the level its activity needs, when it needs one", () => {
    expect(offeredRows([recipe({ level: 3, underLevel: true })])[0]!.level).toEqual({ text: "Requires level 3", short: true });
    expect(offeredRows([recipe({ level: 3, underLevel: false })])[0]!.level).toEqual({ text: "Requires level 3", short: false });
    expect(offeredRows([recipe({ level: 0 }), recipe()]).map((row) => row.level)).toEqual([null, null]);
    expect(core("crafting.ts")).toContain("if (row.level) needs.appendChild(line(row.level.text,");
  });

  test("recipes are grouped by profession and then by skill, those with none last", () => {
    const named = (name: string, profession: string | null, required_skill = 0) => recipe({ name, profession, required_skill });
    const groups = recipeGroups([named("Bandage", null), named("Steel", "Blacksmithing", 50), named("Trout", "Cooking", 1), named("Nails", "Blacksmithing", 1), named("Axe", "Blacksmithing", 50)]);
    expect(groups.map((group) => [group.profession, group.recipes.map((r) => r.name)])).toEqual([
      ["Blacksmithing", ["Nails", "Axe", "Steel"]], ["Cooking", ["Trout"]], [null, ["Bandage"]],
    ]);
  });

  test("while one is made, its row says how far it is", () => {
    const progress = { recipeId: 4, done: 2, count: 5, ms: 2000, active: true };
    expect(progressOf(progress, 4)).toEqual({ text: "2 of 5" });
    expect(progressOf({ ...progress, done: 0, count: 1 }, 4)).toEqual({ text: "Making" });
    expect(progressOf(progress, 3)).toBeNull();
    expect(progressOf({ ...progress, active: false }, 4)).toBeNull();
    expect(progressOf(null, 4)).toBeNull();
  });

  test("how many to make is a whole number from 1 to the most", () => {
    expect(clampCount("3", 100)).toBe(3);
    expect(clampCount("0", 100)).toBe(1);
    expect(clampCount("250", 100)).toBe(100);
    expect(clampCount("abc", 100)).toBe(1);
    expect(clampCount(2.7, 100)).toBe(2);
  });

  test("making sends the recipe, how many and the station", () => {
    expect(makeRequest(4, 3, "forge")).toEqual({ type: "CRAFT_MAKE", data: { recipeId: 4, count: 3, station: "forge" } });
  });
});

describe("the client wiring", () => {
  test("the packets are handled", () => {
    const socket = core("socket.ts");
    expect(socket).toContain('case "CRAFT_STATIONS": {');
    expect(socket).toContain('case "CRAFT_RECIPES": {');
    expect(socket).toContain('case "CRAFT_RESULT": {');
    expect(socket).toContain('case "CRAFT_PROGRESS": {');
    expect(socket).toContain('case "PROFESSIONS": {');
    expect(socket).toContain('case "TRAINER_OFFERS": {');
  });

  test("stations are drawn where mailboxes are, and clicked, tapped and walked up to", () => {
    expect(core("renderer.ts")).toContain("for (const spot of (window as any).craftStationsHere?.(String(window.mapData?.name ?? \"\")) ?? []) {");
    const events = core("events.ts");
    expect(events).toContain("!openNearestMailbox() && !openNearestStation()");
    expect(events).toContain("if (!isTouch && craftStationAt(worldX, worldY, slop)) {");
    expect(events).toContain("else if (craftStationAt(worldX, worldY, TOUCH_TARGET_SLOP)) openStationAt(worldX, worldY, TOUCH_TARGET_SLOP);");
  });

  test("the Make button is off for a recipe that cannot be made", () => {
    expect(core("crafting.ts")).toContain("make.disabled = !row.canMake;");
  });
});

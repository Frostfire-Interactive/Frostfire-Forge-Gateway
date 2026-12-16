// The tiles players use for activities: which are at a point, which are near enough, and what the game does with them.
import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { activitiesAt, activityOf, choiceReply, inReach, marksOn, setActivityTiles, shortestReel, tilesRevision } from "../webserver/public/js/core/tileuse.ts";
import { practiceLine } from "../webserver/public/js/core/professionrules.ts";

const core = (file: string) => readFileSync(join(import.meta.dir, "../webserver/public/js/core", file), "utf8").replace(/\r\n/g, "\n");
const FISH = 2, MINE = 7, GONE = 9;
const data = {
  tilesets: { water: { 3: [FISH], 4: [FISH, MINE] }, rocks: { 0: [MINE, GONE] } },
  activities: { [FISH]: { name: "Fishing", verb: "fish", reach: 256, line: true }, [MINE]: { name: "Mining", verb: "mine", reach: 80, line: false } },
};
beforeEach(() => setActivityTiles(data));

test("the marks of a map's tilesets, by the numbers its layers hold", () => {
  const all = marksOn([{ key: "grass", firstgid: 1 }, { key: "water", firstgid: 100 }, { key: "rocks", firstgid: 200 }]);
  expect([...all]).toEqual([[103, [FISH]], [104, [FISH, MINE]], [200, [MINE]]]);
  // of those done with a line alone: where a bobber floats
  expect([...marksOn([{ key: "water", firstgid: 100 }, { key: "rocks", firstgid: 200 }], true).keys()]).toEqual([103, 104]);
});

test("what is done at a point, from the topmost tile down, each once", () => {
  const marks = marksOn([{ key: "water", firstgid: 100 }, { key: "rocks", firstgid: 200 }]);
  expect(activitiesAt(marks, [200, 0, 104])).toEqual([MINE, FISH]);
  expect(activitiesAt(marks, [5, 103])).toEqual([FISH]);
  expect(activitiesAt(marks, [5, 0])).toEqual([]);
});

test("a point out of every activity's reach gives none", () => {
  expect(inReach([MINE, FISH], 80)).toEqual([MINE, FISH]);
  expect(inReach([MINE, FISH], 81)).toEqual([FISH]);
  expect(inReach([MINE, FISH], 257)).toEqual([]);
  expect(inReach([GONE], 1)).toEqual([]);
});

test("a save changes what is marked, and news that is no list marks nothing", () => {
  const before = tilesRevision();
  setActivityTiles({ ...data, tilesets: { water: { 3: [MINE] } } });
  expect(tilesRevision()).toBeGreaterThan(before);
  expect([...marksOn([{ key: "water", firstgid: 100 }])]).toEqual([[103, [MINE]]]);
  for (const bad of [null, {}, { tilesets: [], activities: null }]) {
    setActivityTiles(bad);
    expect([marksOn([{ key: "water", firstgid: 100 }]).size, activityOf(FISH)]).toEqual([0, undefined]);
  }
});

describe("the game", () => {
  const fishing = core("fishing.ts"), socket = core("socket.ts");
  test("uses a tile, and sends the activity picked when more than one is meant", () => {
    expect(fishing).toContain('sendRequest({ type: "TILE_USE", data: { x: Math.floor(worldX), y: Math.floor(worldY) } })');
    expect(fishing).toContain("sendRequest(choiceReply(data, id))");
    for (const type of ["LINE_REEL", "LINE_LAND", "LINE_CANCEL"]) expect(fishing).toContain(`type: "${type}"`);
    expect(socket.match(/case "(LINE|TILE_CHOICES|ACTIVITY_TILES|TILE_ACTIVITY_DATA)":/g)?.length).toBe(4);
    expect(fishing + socket).not.toMatch(/FISH_|"FISHING/);
  });

  test("lands what bit no sooner than the server takes it, and casts without a staff at once", () => {
    expect(fishing).not.toContain("MIN_LAND_S");
    expect(fishing).toContain("line.biteAge < line.landFrom");
    expect(fishing).toContain("line.staff && !staffTip(p) && line.age < POSE_WAIT_S");
  });
});

test("the shortest reel is the activity's own, also when it is none at all", () => {
  expect([shortestReel(0), shortestReel(2500), shortestReel(undefined), shortestReel(null)]).toEqual([0, 2.5, 1.2, 1.2]);
  expect(core("fishing.ts")).toContain("landFrom: shortestReel(data.reel) + LAND_SPARE_S");
});

test("a profession says what is done in it, unless that is only its own name", () => {
  const held = (activities?: string[]) => ({ name: "Fishing", activities }) as any;
  expect(practiceLine(held(["Fishing", "Gathering"]))).toBe("Fishing, Gathering");
  expect([practiceLine(held(["fishing"])), practiceLine(held([])), practiceLine(held())]).toEqual(["", "", ""]);
  expect(core("professions.ts")).toContain("practiceLine(");
});

test("a pick of more than one thing to do is sent back with what was asked about: a tile or a body", () => {
  expect(choiceReply({ x: 5, y: 9 }, 7)).toEqual({ type: "TILE_USE", data: { x: 5, y: 9, activity: 7 } });
  expect(choiceReply({ creature: 12 }, 7)).toEqual({ type: "BODY_USE", data: { id: 12, activity: 7 } });
});

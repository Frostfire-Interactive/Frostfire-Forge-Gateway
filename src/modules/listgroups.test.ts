import { describe, expect, test } from "bun:test";
import { keyLevels, totalsByLevel } from "../webserver/public/js/core/gamesettingslogic";
import { FoldedList, groupEntries, spotOf, spotsOfCreatures, type Place, type Spot } from "../webserver/public/js/core/listgroups";

const square = (name: string, x: number, y: number, size: number) =>
  ({ name, bbox: { x, y, w: size, h: size }, outline: [[[x, y], [x + size, y], [x + size, y + size], [x, y + size]]] }) as any;

const places: Place[] = [
  { map: "land", tile: [16, 16], zones: [square("Meadow", 0, 0, 100), square("Village", 10, 10, 10), square("Dunes", 100, 0, 100)] },
  { map: "attic", tile: [16, 16], zones: [] },
  { map: "deep_one", name: "The Deep One", type: "dungeon", tile: [16, 16], zones: [] },
  { map: "big_one", name: "A Big One", type: "raid", tile: [16, 16], zones: [] },
];
const RANKS = ["normal", "elite", "rare", "rare_elite", "boss"].map((id) => ({ id, name: id.toUpperCase() }));
const NONE: Spot = { id: "none", name: "No spawn points", note: "", order: 4 };
const at = (template_id: number, map: string, tx: number, ty: number, pool_id: number | null = null) => ({ template_id, map, x: tx * 16, y: ty * 16, pool_id });
const creature = (id: number, rank = "normal") => ({ id, rank });
const group = (creatures: any[], spawns: any[], pools: any[] = []) => {
  const spots = spotsOfCreatures(spawns, pools, places);
  return groupEntries(creatures, (c) => spots.get(c.id) ?? [NONE], (c) => [c.rank], RANKS);
};

describe("grouping a list", () => {
  test("by zone, then by kind in order, each entry counted once a zone", () => {
    const zones = group([creature(1), creature(2, "boss"), creature(3, "elite")],
      [at(1, "land", 50, 50), at(1, "land", 60, 60), at(2, "land", 51, 50), at(3, "land", 52, 50), at(1, "land", 150, 50)]);
    expect(zones.map((z) => [z.name, z.note, z.count])).toEqual([["Dunes", "Land", 1], ["Meadow", "Land", 3]]);
    expect(zones[1]!.kinds.map((k) => [k.name, k.entries.map((c) => c.id)])).toEqual([["NORMAL", [1]], ["ELITE", [3]], ["BOSS", [2]]]);
    const ids = zones.flatMap((z) => [z.id, ...z.kinds.map((k) => k.id)]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("the smallest zone counts, and dungeons, raids, plain maps and what is nowhere have groups of their own", () => {
    const zones = group([1, 2, 3, 4, 5, 6, 7].map((id) => creature(id)), [
      at(1, "land", 15, 15), at(2, "land", 500, 500), at(3, "attic.json", 1, 1), at(4, "deep_one", 1, 1), at(5, "big_one", 1, 1), at(6, "gone", 1, 1),
    ]);
    expect(zones.map((z) => [z.name, z.note])).toEqual([
      ["Village", "Land"], ["Attic", ""], ["Gone", ""], ["Land, outside its zones", ""], ["The Deep One", "Dungeon"], ["A Big One", "Raid"], ["No spawn points", ""],
    ]);
  });

  test("the rare creature of a pool is where the pool's spawn points are, and an unknown kind comes last", () => {
    const zones = group([creature(2, "very_odd"), creature(1, "boss")], [at(1, "land", 50, 50, 9)], [{ id: 9, rare_template_id: 2 }]);
    expect(zones).toHaveLength(1);
    expect(zones[0]!.kinds.map((k) => k.name)).toEqual(["BOSS", "Very odd"]);
  });

  test("an entry of several kinds is under each, and counted once", () => {
    const [only] = groupEntries([{ id: 1 }], () => [spotOf("attic", 0, 0, places[1])], () => ["a", "b"], []);
    expect(only!.count).toBe(1);
    expect(only!.kinds.map((k) => k.entries.length)).toEqual([1, 1]);
  });
});

describe("a folded list", () => {
  const spawns = [at(1, "land", 50, 50), at(2, "land", 50, 50), at(2, "land", 150, 50)];
  const groups = () => group([creature(1), creature(2, "boss")], spawns);
  const setup = () => {
    let drawn = 0;
    const list = new FoldedList<any>(() => { drawn++; });
    const rows = (query = "", over = groups(), selected = 0) =>
      list.rows(over, { query, holds: (c) => c.id === selected, rowOf: (c) => ({ id: String(c.id), name: `c${c.id}`, onOpen: () => undefined }) });
    const names = (...args: Parameters<typeof rows>) => rows(...args).map((r) => r.name);
    const press = (name: string, query = "") => (rows(query).find((r) => "head" in r && r.name === name) as any).onToggle();
    return { list, rows, names, press, drawn: () => drawn };
  };

  test("starts closed, and each heading opens and closes what is under it", () => {
    const { names, press, drawn, rows } = setup();
    expect(names()).toEqual(["Dunes", "Meadow"]);
    press("Meadow");
    expect(names()).toEqual(["Dunes", "Meadow", "NORMAL", "BOSS"]);
    press("BOSS");
    expect(names()).toEqual(["Dunes", "Meadow", "NORMAL", "BOSS", "c2"]);
    press("Meadow");
    expect(names()).toEqual(["Dunes", "Meadow"]);
    press("Meadow");
    expect(names()).toEqual(["Dunes", "Meadow", "NORMAL", "BOSS", "c2"]);
    expect(drawn()).toBe(4);
    const keys = rows("x").map((r) => ("head" in r ? r.head : r.key));
    expect(new Set(keys).size).toBe(keys.length);
  });

  test("a search opens all it found, a heading closed in it stays closed until the search changes, and the list is as it was after it", () => {
    const { names, press } = setup();
    expect(names("c")).toEqual(["Dunes", "BOSS", "c2", "Meadow", "NORMAL", "c1", "BOSS", "c2"]);
    press("Dunes", "c");
    expect(names("c")).toEqual(["Dunes", "Meadow", "NORMAL", "c1", "BOSS", "c2"]);
    expect(names("cc")).toHaveLength(8);
    expect(names()).toEqual(["Dunes", "Meadow"]);
  });

  test("show opens the headings over an entry once, and the headings say they hold the open one", () => {
    const { list, names, rows } = setup();
    list.show(groups(), (c) => c.id === 2);
    expect(names()).toEqual(["Dunes", "BOSS", "c2", "Meadow"]);
    list.show(groups(), (c) => c.id === 2);
    expect(names()).toEqual(["Dunes", "BOSS", "c2", "Meadow"]);
    expect(rows("", groups(), 1).filter((r) => "head" in r && r.holds).map((r) => r.name)).toEqual(["Meadow"]);
  });

  test("a lone heading starts open, and a flat one lists its entries right under it", () => {
    const { names, press } = setup();
    const lone = group([creature(1)], [at(1, "land", 50, 50)]);
    expect(names("", lone)).toEqual(["Meadow", "NORMAL"]);
    const flat = groupEntries([creature(1), creature(2)], (c) => [c.id === 1 ? { id: "w", name: "Worlds", note: "", order: -1, flat: true, open: true } : NONE], (c) => [c.rank], RANKS);
    expect(names("", flat)).toEqual(["Worlds", "c1", "No spawn points"]);
    press("Meadow");
  });
});

test("the levels table: key levels, and the total before each level", () => {
  const levels = Array.from({ length: 23 }, (_, i) => i + 1);
  expect(keyLevels(levels)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 23]);
  expect(keyLevels([])).toEqual([]);
  expect([...totalsByLevel([[1, 10], [2, 20], [3, 40]])]).toEqual([[1, 0], [2, 10], [3, 30]]);
});

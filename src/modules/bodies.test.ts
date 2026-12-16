import { describe, expect, test } from "bun:test";
import { nearestBody, usesFor, useWords, type BodyUse } from "../webserver/public/js/core/bodies";

const use = (over: Partial<BodyUse> = {}): BodyUse => ({ activity: 7, name: "Skinning", verb: "skin", reach: 100, profession: 3, ...over });
const body = (id: number, x: number, over: Record<string, any> = {}) => ({ id, x, y: 0, state: "dead", lootable: false, uses: [use()], ...over });

describe("what can be done on a body", () => {
  test("leaves out what is done in professions the player lacks, and keeps what needs none", () => {
    const free = use({ activity: 8, verb: "search", profession: null });
    expect(usesFor([use(), free], [3])).toEqual([use(), free]);
    expect(usesFor([use(), free], [1])).toEqual([free]);
    expect(usesFor(undefined, [3])).toEqual([]);
    // what the server would refuse now is not offered, though a click still asks it
    expect(usesFor([use({ barred: true }), free], [3])).toEqual([free]);
  });

  test("is done on the nearest body in reach of it", () => {
    const near = body(1, 60, { uses: [use({ reach: 50 })] }), far = body(2, 90), further = body(3, 95);
    expect(nearestBody([near, further, far], 0, 0, [3])).toBe(far);
    expect(nearestBody([near, far], 20, 0, [3])).toBe(near);
    expect(nearestBody([far], 0, 0, [])).toBeNull();
    expect(nearestBody([body(1, 101)], 0, 0, [3])).toBeNull();
  });

  test("not on one with loot for the player, nor on one that lives", () => {
    expect(nearestBody([body(1, 10, { lootable: true }), body(2, 10, { state: "idle" }), body(3, 10, { uses: undefined })], 0, 0, [3])).toBeNull();
  });

  test("is said in its verbs, of those in reach, each once", () => {
    const found = body(1, 60, { uses: [use(), use({ activity: 8 }), use({ activity: 9, verb: "harvest" }), use({ activity: 10, verb: "poke", reach: 10 }), use({ activity: 11, verb: "bless", profession: 5 })] });
    expect(useWords(found, 0, 0, [3])).toBe("Skin / Harvest");
  });
});

test("a click on a body sends what it is for, also when something keeps the player from all of it", async () => {
  const source = await Bun.file(new URL("../webserver/public/js/core/creatureloot.ts", import.meta.url)).text();
  expect(source).toMatch(/else if \(corpse\.uses\?\.length\) sendRequest\(\{ type: "BODY_USE"/);
});

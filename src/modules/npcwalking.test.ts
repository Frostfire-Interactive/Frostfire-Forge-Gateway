import { describe, expect, test } from "bun:test";
import { editableNpcAt } from "../webserver/public/js/core/npcpick.ts";
import { cycleMs, isAway, poseAt, walkOf, walkPose } from "../webserver/public/js/core/npcwalking.ts";

// A path that goes through a door: where the client has the NPC must be where the server has it (npcwalk.test.ts there).

const points = [{ x: 0, y: 0, wait: 0 }, { x: 100, y: 0, wait: 0 }, { x: 20, y: 80, wait: 0, map: "house_1" }, { x: 20, y: 30, wait: 4000, map: "house_1" }, { x: 20, y: 80, wait: 0, map: "house_1" }, { x: 100, y: 0, wait: 0 }];
const walk = walkOf({ speed: 50, points }, "overworld.json")!;

describe("a walking NPC's path through a door", () => {
  test("a point that names no map is on the NPC's own; a path on one map names none", () => {
    expect(walk.points.map((p) => p.map)).toEqual(["overworld.json", "overworld.json", "house_1", "house_1", "house_1", "overworld.json"]);
    expect(walkOf({ speed: 50, points: points.slice(0, 2) }, "overworld")!.points).toEqual(points.slice(0, 2));
  });

  test("is on one map at a time and takes no time through the door", () => {
    expect(cycleMs(walk)).toBe(10_000);
    expect(walkPose(walk, 1000)).toMatchObject({ x: 50, y: 0, direction: "right", moving: true });
    expect(walkPose(walk, 2500)).toEqual({ x: 20, y: 55, direction: "up", moving: true, map: "house_1" });
    expect(walkPose(walk, 5000)).toEqual({ x: 20, y: 30, direction: "up", moving: false, map: "house_1" });
    expect(walkPose(walk, 9000)).toMatchObject({ x: 50, y: 0, direction: "left", moving: true });
  });

  test("is away from the map it is not on", () => {
    const inside = poseAt(walk, null, 5000), outside = poseAt(walk, null, 1000);
    expect([isAway(inside, "overworld"), isAway(inside, "house_1.json"), isAway(outside, "Overworld"), isAway(outside, "house_1")]).toEqual([true, false, false, true]);
    expect(isAway(poseAt(walkOf({ speed: 50, points: points.slice(0, 2) })!, null, 0), "anywhere")).toBe(false);
  });

  test("one that is away cannot be picked, not even in the editor", () => {
    const npc = { id: 1, position: { x: 0, y: 0 }, away: true };
    expect(editableNpcAt([npc], 0, 0, true)).toBeNull();
    expect(editableNpcAt([{ ...npc, away: false }], 0, 0, true)).not.toBeNull();
  });
});

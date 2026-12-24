import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { isAway, poseAt, setNpcHours, walkOf } from "../webserver/public/js/core/npcwalking.ts";

// An NPC with a day and a night: where the client has it must be where the server has it (npcroutine.test.ts there).

const HOUR = 3_600_000, DAY = 24 * HOUR, MIDNIGHT = 20_000 * DAY;
const walk = walkOf({
  speed: 50,
  points: [{ x: 1000, y: 1000, wait: 3000 }, { x: 1400, y: 1000 }, { x: 1400, y: 1400, wait: 5000 }, { x: 1000, y: 1400 }],
  night: { way: [{ x: 1000, y: 600 }, { x: 1600, y: 600, wait: 2000 }, { x: 1600, y: 592 }, { x: 100, y: 300, map: "house_1" }], points: [{ x: 200, y: 200, map: "house_1" }], face: "left" },
}, "overworld")!;
const at = (hour: number, anchor: any = null) => poseAt(walk, anchor, MIDNIGHT + hour * HOUR, 7001);

describe("an NPC with a routine", () => {
  test("keeps to its day path until the server has said the hours", () => {
    for (let h = 0; h < 24; h++) expect(isAway(at(h), "overworld")).toBe(false);
  });

  test("is out by day and at home by night, by the place's clock", () => {
    setNpcHours({ day: 6, night: 20, spread: 60, utcOffset: 0 });
    expect(isAway(at(12), "overworld.json")).toBe(false);
    expect(at(23)).toEqual({ x: 200, y: 200, direction: "left", moving: false, map: "house_1" });
    setNpcHours({ day: 6, night: 20, spread: 60, utcOffset: -5 * 3600 });
    expect(isAway(at(23), "overworld")).toBe(false);
    expect(isAway(at(28), "overworld")).toBe(true);
    // Settings that are no hours change nothing.
    setNpcHours(undefined);
    expect(isAway(at(28), "overworld")).toBe(true);
  });

  test("walks home and back out without a jump, also after a stop to talk", () => {
    setNpcHours({ day: 6, night: 20, spread: 60, utcOffset: 0 });
    const noon = MIDNIGHT + 12 * HOUR;
    for (const anchor of [null, { progress: noon, at: noon + 45_000, face: "up" }]) {
      let last = at(12, anchor), doors = 0;
      for (let now = noon; now < noon + 30 * HOUR; now += 250) {
        const pose = poseAt(walk, anchor, now, 7001);
        if (pose.map !== last.map) doors++;
        else expect(Math.hypot(pose.x - last.x, pose.y - last.y)).toBeLessThanOrEqual(12.5 + 1e-6);
        last = pose;
      }
      expect(doors).toBe(2);
    }
  });

  test("one point by day is where it stands", () => {
    const stands = walkOf({ speed: 50, points: [{ x: 5, y: 6 }], face: "right", night: { way: [], points: [{ x: 50, y: 6 }] } }, "m")!;
    expect(poseAt(stands, null, MIDNIGHT + 12 * HOUR, 1)).toEqual({ x: 5, y: 6, direction: "right", moving: false });
    expect(walkOf({ speed: 50, points: [{ x: 5, y: 6 }] }, "m")).toBeNull();
  });

  test("the login and the settings packets both set the hours", () => {
    const socket = readFileSync(new URL("../webserver/public/js/core/socket.ts", import.meta.url), "utf8");
    expect(socket).toContain('setNpcHours(envelope?.["settings"]?.npcHours)');
    expect(socket).toContain("setNpcHours(data?.npcHours)");
  });
});

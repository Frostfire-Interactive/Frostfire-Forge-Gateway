import { describe, expect, test } from "bun:test";
import { longestStun, stunTime } from "../webserver/public/js/core/stunmark";

const stun = (id: string, remaining: number, duration = remaining, icon = "") => ({ id: `stun:${id}`, remaining, duration, icon });

describe("the mark of a stun", () => {
  test("only a stun counts, and of two the longer one", () => {
    expect(longestStun(null, 0, null)).toBeNull();
    expect(longestStun([{ id: "slow:a", remaining: 5 }, { id: "modifier:stun_immunity", remaining: 15 }], 0, null)).toBeNull();
    expect(longestStun([stun("a", 1), stun("b", 3, 3, "x.png")], 1000, null)).toEqual({ id: "stun:b", icon: "x.png", endTime: 4000 });
  });

  test("a stun of a second and a half is not shown as two, though the server rounds up", () => {
    expect(longestStun([stun("a", 2, 1.5)], 0, null)!.endTime).toBe(1500);
  });

  test("effects that come again do not make a running stun longer", () => {
    const first = longestStun([stun("a", 3)], 0, null);
    expect(longestStun([stun("a", 1, 3)], 2500, first)!.endTime).toBe(3000);
    // one that is over, or a longer one of the same spell, is new
    expect(longestStun([stun("a", 3)], 3500, first)!.endTime).toBe(6500);
    expect(longestStun([stun("a", 3)], 1500, first)!.endTime).toBe(4500);
  });

  test("the time has tenths and stops at 0", () => {
    expect([stunTime(2440, 0), stunTime(100, 200)]).toEqual(["2.4", "0.0"]);
  });
});

import { describe, expect, test } from "bun:test";
import { raisedBy, sizeOf, standsFor } from "../webserver/public/js/core/playersize.ts";

describe("an admin drawn at another size", () => {
  test("everyone without one has the usual size, and nothing over the head moves", () => {
    for (const player of [undefined, {}, { bodySize: null }, { bodySize: 0 }, { bodySize: "x" }, { bodySize: 1 }]) {
      expect(sizeOf(player)).toBe(1);
      expect(raisedBy(player)).toBe(0);
    }
  });

  test("what stands over the head goes up with a large one and down with a small one", () => {
    expect(raisedBy({ bodySize: 3 })).toBe(82);
    expect(raisedBy({ bodySize: 0.5 })).toBe(-20.5);
  });

  test("the pointer on a large one's head is on the head; a small one is as easy to click as any other", () => {
    // Soles at y 119; at size 3 the head's top is 123 px over them.
    const at = standsFor({ bodySize: 3 }, 100, 100, 100, 119 - 123);
    expect(at.x).toBe(100);
    expect(119 - 123 - at.y).toBeCloseTo(-22, 5);
    expect(standsFor({ bodySize: 0.1 }, 100, 100, 110, 90)).toEqual({ x: 100, y: 100 });
  });
});

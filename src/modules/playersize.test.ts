import { describe, expect, test } from "bun:test";
import { placeOn, raisedBy, scaleBody, sizeOf, standsFor, unscaleBody } from "../webserver/public/js/core/playersize.ts";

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

  test("what they left in the world is drawn where it lies, however they walk on, and new smoke comes off their body", () => {
    for (const player of [{ bodySize: 2.5 }, { bodySize: 0.5 }, {}]) for (const x of [100, 104, 131]) {
      let at = { a: 1, e: 0, f: 0 };
      const context: any = { translate: (dx: number, dy: number) => { at = { a: at.a, e: at.e + at.a * dx, f: at.f + at.a * dy }; }, scale: (by: number) => { at = { ...at, a: at.a * by }; } };
      const drawn = (px: number, py: number) => [at.a * px + at.e, at.a * py + at.f];
      scaleBody(context, player, x, 50);
      const [headX, headY] = drawn(x + 7, 30), place = placeOn(player, x, 50, x + 7, 30);
      expect(place.x).toBeCloseTo(headX!);
      expect(place.y).toBeCloseTo(headY!);
      unscaleBody(context, player, x, 50);
      expect(drawn(80, 60)[0]).toBeCloseTo(80);
      expect(drawn(80, 60)[1]).toBeCloseTo(60);
    }
  });

  test("the pointer on a large one's head is on the head; a small one is as easy to click as any other", () => {
    // Soles at y 119; at size 3 the head's top is 123 px over them.
    const at = standsFor({ bodySize: 3 }, 100, 100, 100, 119 - 123);
    expect(at.x).toBe(100);
    expect(119 - 123 - at.y).toBeCloseTo(-22, 5);
    expect(standsFor({ bodySize: 0.1 }, 100, 100, 110, 90)).toEqual({ x: 100, y: 100 });
  });
});

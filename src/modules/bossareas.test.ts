import { describe, expect, test } from "bun:test";
import { anyAreas, applyGround, clearAreas, drawAreas } from "../webserver/public/js/core/bossareas";
import { queuePaint, takePaints } from "../webserver/public/js/core/glowqueue";

describe("marks in the dark", () => {
  test("what is painted again above the darkness is handed over once", () => {
    const m = {} as DOMMatrix, paint = () => {};
    queuePaint(m, paint);
    expect(takePaints()).toEqual([{ m, paint }]);
    expect(takePaints()).toEqual([]);
  });

  test("ground that burns on counts as marked, with no cast going on", () => {
    clearAreas();
    expect(anyAreas([])).toBe(false);
    applyGround({ id: 1, ground: 1, shape: "circle", x: 10, y: 10, size: 48, leftMs: 5000 });
    expect(anyAreas([])).toBe(true);
    applyGround({ id: 1, ground: 1, over: true });
    expect(anyAreas([])).toBe(false);
  });
});

describe("a blast that walls shelter from", () => {
  /** What is drawn for a cast of one shape, halfway through: the names of the calls and how far its circles reach. */
  function drawn(shape: string) {
    const calls: string[] = [], radii: number[] = [];
    const ctx = new Proxy({} as any, {
      // (a plain canvas: the card's own way to draw a mark is compared in bothways.test.ts)
      get: (_t, name: string) => name === "mark" ? undefined : (...args: number[]) => {
        calls.push(name);
        if (name === "arc") radii.push(args[2]!);
        return { addColorStop() {} };
      },
      set: () => true,
    });
    clearAreas();
    drawAreas(ctx, [{ areas: [{ shape, x: 400, y: 400, angle: 0, size: 400, width: 0 }], startedAt: 0, endsAt: 1000 }], () => null, 500);
    return { calls, radii };
  }

  test("shows no ground, no edge and not how far it reaches", () => {
    const { calls, radii } = drawn("sight");
    expect(calls).toContain("fill");
    expect(calls).not.toContain("stroke");
    expect(calls).not.toContain("lineTo");
    for (const r of radii) expect(r).toBeLessThan(100);
  });

  test("other shapes still mark all they hit", () => {
    const { calls, radii } = drawn("circle");
    expect(calls).toContain("stroke");
    expect(radii).toContain(400);
  });
});

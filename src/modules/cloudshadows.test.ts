import { describe, expect, test } from "bun:test";
import { FIELD, OVERCAST_DIM, SHADOW_DARK, TILE, cloudCoverOf, cloudField, drawCloudShadows, patternOffset, shadowMask, shadowStrength } from "../webserver/public/js/core/cloudshadows.ts";

describe("cloudCoverOf", () => {
  test("uses a real reading's cloud cover when the weather has one", () => {
    expect(cloudCoverOf("clear", { clouds: 37 })).toBeCloseTo(0.37, 5);
    expect(cloudCoverOf("thunderstorm", { clouds: 0 })).toBe(0);
    expect(cloudCoverOf("clear", { clouds: 250 })).toBe(1);
  });

  test("guesses from the look without one: a storm darker than a clear day", () => {
    expect(cloudCoverOf("clear", {})).toBeLessThan(cloudCoverOf("rainy", {}));
    expect(cloudCoverOf("rainy", {})).toBeLessThan(cloudCoverOf("thunderstorm", {}));
    expect(cloudCoverOf("darkness", null)).toBe(0);
    expect(cloudCoverOf("clear", { clouds: null })).toBe(0.2);
  });
});

describe("the shadow field", () => {
  const field = cloudField();

  test("tiles: its edges meet with no seam", () => {
    let worst = 0;
    for (let i = 0; i < FIELD; i++) {
      worst = Math.max(worst, Math.abs(field[i * FIELD] - field[i * FIELD + FIELD - 1]));
      worst = Math.max(worst, Math.abs(field[i] - field[(FIELD - 1) * FIELD + i]));
    }
    expect(worst).toBeLessThan(0.08);
  });

  test("shades as much of the ground as the sky has cloud", () => {
    for (const cover of [0.1, 0.3, 0.5, 0.8]) {
      const mask = shadowMask(field, cover);
      const shaded = mask.reduce((sum, v) => sum + v, 0) / mask.length;
      expect(Math.abs(shaded - cover)).toBeLessThan(0.06);
    }
    expect(shadowMask(field, 0).every((v) => v === 0)).toBe(true);
    expect(shadowMask(field, 1).every((v) => v === 1)).toBe(true);
  });

  test("more cloud only adds shadow: every patch of a lighter sky is still shaded under a cloudier one", () => {
    const light = shadowMask(field, 0.3), heavy = shadowMask(field, 0.6);
    for (let i = 0; i < light.length; i++) expect(heavy[i]).toBeGreaterThanOrEqual(light[i] - 1e-6);
  });
});

describe("shadowStrength", () => {
  test("casts no shadow at night", () => {
    expect(shadowStrength(0.5, 0)).toEqual({ patches: 0, overcast: 0 });
  });

  test("by day a part-cloudy sky casts patches; an overcast one only dims evenly", () => {
    const partly = shadowStrength(0.5, 1), overcast = shadowStrength(1, 1);
    expect(partly.patches).toBe(SHADOW_DARK);
    expect(partly.overcast).toBe(0);
    expect(overcast.patches).toBe(0);
    expect(overcast.overcast).toBe(OVERCAST_DIM);
  });
});

describe("drawing the shadows", () => {
  // A canvas that records what is drawn on it; the masks are made on canvases of their own.
  function fakeCanvas() {
    const calls: Array<{ kind: string; args: unknown[]; alpha: number; transform?: unknown }> = [];
    const ctx: any = {
      globalAlpha: 1, fillStyle: "", imageSmoothingEnabled: true,
      save() {}, restore() {},
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {},
      createPattern: (_img: unknown, repeat: string) => {
        const pattern: any = { repeat, transform: null, setTransform(m: unknown) { pattern.transform = m; } };
        return pattern;
      },
      drawImage(...args: unknown[]) { calls.push({ kind: "drawImage", args, alpha: ctx.globalAlpha }); },
      fillRect(...args: unknown[]) { calls.push({ kind: "fillRect", args, alpha: ctx.globalAlpha, transform: ctx.fillStyle?.transform, repeat: ctx.fillStyle?.repeat } as any); },
    };
    return { ctx, calls };
  }
  (globalThis as any).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCanvas().ctx }) };

  test("fills the view with one repeating pattern instead of tiles side by side, so no seam blinks where tiles meet", () => {
    const { ctx, calls } = fakeCanvas();
    const view = { daylight: 1, mph: 10, windDirection: "right", viewX: 1234.4, viewY: 5678.7, viewWidth: 1920, viewHeight: 1080 };
    for (let frame = 0; frame < 30; frame++) drawCloudShadows(ctx, { ...view, deltaMs: 16.7, cover: 0.4 });
    expect(calls.some((c) => c.kind === "drawImage")).toBe(false);
    const fills = calls.filter((c) => c.kind === "fillRect");
    expect(fills.length).toBeGreaterThan(0);
    for (const fill of fills) {
      expect(fill.args).toEqual([0, 0, view.viewWidth, view.viewHeight]);
      expect((fill as any).repeat).toBe("repeat");
    }
  });

  test("the pattern starts within one tile of the view, however far the clouds have drifted", () => {
    for (const [drift, view] of [[0, 0], [10, 2500], [-7, 3], [2_400_000.5, 1.25], [-9_999_999.75, 123456]]) {
      const at = patternOffset(drift, view);
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThan(TILE);
      // the same place in the pattern as without the wrap
      const unwrapped = drift - view;
      expect(Math.abs(((unwrapped - at) / TILE) - Math.round((unwrapped - at) / TILE))).toBeLessThan(1e-9);
    }
  });
});

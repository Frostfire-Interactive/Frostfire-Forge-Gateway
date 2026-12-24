import { afterAll, expect, test } from "bun:test";
// nameplatecache.ts draws into canvases it makes: a stand-in canvas that counts the text it draws.
const page = globalThis as any;
const realDocument = page.document;
let textDrawn = 0;
function fakeContext(): any {
  return {
    font: "", textAlign: "", fillStyle: "", strokeStyle: "", shadowColor: "", shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
    measureText: (text: string) => ({ width: text.length * 7, actualBoundingBoxAscent: 11, actualBoundingBoxDescent: 3 }),
    scale() {},
    strokeText() { textDrawn++; },
    fillText() { textDrawn++; },
  };
}
page.document = { createElement: () => ({ width: 0, height: 0, getContext: () => fakeContext() }) };
const plates = await import("../webserver/public/js/core/nameplatecache");

afterAll(() => {
  page.document = realDocument;
});

/** The world canvas: its zoom, and the images stamped on it. */
function world(scale: number) {
  const stamped: Array<{ x: number; y: number; w: number; h: number }> = [];
  return {
    stamped,
    getTransform: () => ({ a: scale, b: 0 }),
    drawImage: (_canvas: unknown, x: number, y: number, w: number, h: number) => void stamped.push({ x, y, w, h }),
  } as any;
}

test("a name is drawn once, then only stamped, centred on x with its baseline at y", () => {
  const ctx = world(1);
  textDrawn = 0;
  const half = plates.drawPlateText(ctx, "Alice", 100, 200, "14px 'Comic Relief'", "#fff", 2);
  plates.drawPlateText(ctx, "Alice", 300, 400, "14px 'Comic Relief'", "#fff", 2);
  expect(textDrawn).toBe(2);
  expect(half).toBe(17.5);
  expect(ctx.stamped[0].x + ctx.stamped[0].w / 2).toBe(100);
  expect(ctx.stamped[0].y).toBe(200 - 4 - 11);
  expect(ctx.stamped[1].x - ctx.stamped[0].x).toBe(200);
});

test("a name is stamped on whole pixels of the screen, wherever the character stands", () => {
  const ctx = world(1);
  ctx.getTransform = () => ({ a: 1, b: 0, c: 0, d: 1, e: 640.4, f: 360.7 });
  plates.drawPlateText(ctx, "Alice", 100.3, 200.8, "14px x", "#fff", 2);
  for (const v of [ctx.stamped[0].x + 640.4, ctx.stamped[0].y + 360.7]) expect(Math.abs(v - Math.round(v))).toBeLessThan(1e-6);
});

test("another colour, or a zoom past the next quarter step, draws it again", () => {
  textDrawn = 0;
  plates.drawPlateText(world(1), "Bob", 0, 0, "14px x", "#fff", 2);
  plates.drawPlateText(world(1), "Bob", 0, 0, "14px x", "#0f0", 2);
  plates.drawPlateText(world(1.05), "Bob", 0, 0, "14px x", "#fff", 2);
  plates.drawPlateText(world(1.5), "Bob", 0, 0, "14px x", "#fff", 2);
  expect(textDrawn).toBe(6);
});

test("the zoom is taken in quarter steps, never under a quarter", () => {
  expect(plates.plateScale(world(1.1))).toBe(1);
  expect(plates.plateScale(world(1.2))).toBe(1.25);
  expect(plates.plateScale(world(0.05))).toBe(0.25);
});

import { expect, test } from "bun:test";

const read = async (path: string) => (await Bun.file(new URL(`../webserver/public/js/core/${path}`, import.meta.url)).text()).replace(/\r/g, "");

/** drawSpeech by itself: chat.ts brings the whole client along. */
async function speech(): Promise<(ctx: any, text: string, x: number, bottomY: number) => void> {
  const from = await read("chat.ts"), part = (start: string, end: string) => from.slice(from.indexOf(start), from.indexOf(end, from.indexOf(start)) + end.length);
  const js = new Bun.Transpiler({ loader: "ts" }).transformSync(`${part("function getLines", "\n}\n")}${part("const OVER_HEAD", ";\n")}${part("function drawSpeech", "\n}\n")}globalThis.__speech = drawSpeech;`);
  const inScreenPixels = (ctx: any, x: number, y: number, zoom: number, draw: () => void) => { ctx.at = { a: 1, b: 0, c: 0, d: 1, e: x * zoom, f: y * zoom }; draw(); };
  new Function("inScreenPixels", "speechSize", "worldZoom", js)(inScreenPixels, () => 18, () => 2);
  return (globalThis as any).__speech;
}

test("what is said stands right over the head, on whole pixels wherever the player is between two steps", async () => {
  const draw = await speech(), at: any[] = [];
  const ctx: any = { getTransform() { return this.at; }, setTransform(...m: number[]) { this.at = { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; }, measureText: (t: string) => ({ width: t.length * 7.3 }), fillRect: (x: number, y: number, w: number, h: number) => at.push([x, y, w, h]), fillText: () => at.push([ctx.at.e, ctx.at.f]) };
  for (const x of [100, 100.13, 100.37, 100.61]) draw(ctx, "Hello", x, 50.21);
  const rects = at.filter((a) => a.length === 4), spots = at.filter((a) => a.length === 2);
  expect(new Set(rects.map(String)).size).toBe(1);
  expect(rects[0].every(Number.isInteger)).toBe(true);
  expect(spots.every((s) => s.every(Number.isInteger))).toBe(true);
  expect(spots[0]).toEqual([200, 86]);
});

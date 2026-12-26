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
  expect(spots[0]).toEqual([200, 94]);
});

/** showChat and endCast of a player by themselves, for the player with this id on the screen of "me". */
async function speaker(id: string): Promise<{ player: any; heights: number[] }> {
  const from = await read("player.ts"), part = (name: string) => { const start = from.indexOf(`    ${name}: function`); return from.slice(start, from.indexOf("\n    },", start) + 7); };
  const js = new Bun.Transpiler({ loader: "ts" }).transformSync(`globalThis.__speaker = {\n${part("showChat")}\n${part("endCast")}\n};`);
  const heights: number[] = [];
  new Function("drawSpeech", "raisedBy", "cachedPlayerId", js)((_c: any, _t: string, _x: number, y: number) => heights.push(y), () => 0, "me");
  return { player: Object.assign((globalThis as any).__speaker, { id, chat: "Hello", renderPosition: { x: 0, y: 100 }, castingSpell: null, castingStartTime: 0, castingDuration: 0, castingInterrupted: false }), heights };
}

test("one's own cast never lifts what one says: its bar is at the hotbar", async () => {
  const { player, heights } = await speaker("me");
  Object.assign(player, { castingSpell: "Voidform", castingDuration: 2000 });
  player.showChat({});
  expect(heights).toEqual([80]);
});

test("another player's words stand over their cast bar, and come down when the cast is over", async () => {
  const { player, heights } = await speaker("other");
  Object.assign(player, { castingSpell: "Fireball", castingDuration: 2000 });
  for (const now of [1000, 2000]) { player.endCast(now); player.showChat({}); }
  Object.assign(player, { castingSpell: "Interrupted", castingInterrupted: true, castingStartTime: 2000, castingDuration: 1500 });
  for (const now of [3499, 3500]) { player.endCast(now); player.showChat({}); }
  expect(heights).toEqual([50, 80, 50, 80]);
  expect(player.castingInterrupted).toBe(false);
});

test("everyone's cast is ended, one's own too, before anything is drawn over the heads", async () => {
  const from = await read("renderer.ts");
  const ends = from.indexOf("for (const p of visiblePlayers) p.endCast(");
  expect(ends).toBeGreaterThan(0);
  expect(ends).toBeLessThan(from.indexOf("p.showChat("));
});

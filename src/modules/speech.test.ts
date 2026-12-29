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
  expect(spots[0]).toEqual([200, 97]);
});

/** showChat and endCast of a player by themselves, for the player with this id on the screen of "me". */
async function speaker(id: string): Promise<{ player: any; heights: number[] }> {
  const from = await read("player.ts"), part = (name: string) => { const start = from.indexOf(`    ${name}: function`); return from.slice(start, from.indexOf("\n    },", start) + 7); };
  const js = new Bun.Transpiler({ loader: "ts" }).transformSync(`globalThis.__speaker = {\n${part("showChat")}\n${part("endCast")}\n};`);
  const heights: number[] = [];
  new Function("drawSpeech", js)((_c: any, _t: string, _x: number, y: number) => heights.push(y));
  return { player: Object.assign((globalThis as any).__speaker, { id, chat: "Hello", overHead: () => 50, renderPosition: { x: 0, y: 100 }, castingSpell: null, castingStartTime: 0, castingDuration: 0, castingInterrupted: false }), heights };
}

test("one's own cast never lifts what one says: its bar is at the hotbar", async () => {
  const { player, heights } = await speaker("me");
  Object.assign(player, { castingSpell: "Voidform", castingDuration: 2000 });
  player.showChat({});
  expect(heights).toEqual([50]);
});

test("another player's words stand right on the plate over their head, and do not move for a cast", async () => {
  const { player, heights } = await speaker("other");
  Object.assign(player, { castingSpell: "Fireball", castingDuration: 2000 });
  for (const now of [1000, 2000]) { player.endCast(now); player.showChat({}); }
  Object.assign(player, { castingSpell: "Interrupted", castingInterrupted: true, castingStartTime: 2000, castingDuration: 1500 });
  for (const now of [3499, 3500]) { player.endCast(now); player.showChat({}); }
  expect(heights).toEqual([50, 50, 50, 50]);
  expect(player.castingInterrupted).toBe(false);
});

test("everyone's cast is ended, one's own too, before anything is drawn over the heads", async () => {
  const from = await read("renderer.ts");
  const ends = from.indexOf("for (const p of visiblePlayers) p.endCast(");
  expect(ends).toBeGreaterThan(0);
  expect(ends).toBeLessThan(from.indexOf("p.showChat("));
});

test("the clouds of those who type are drawn before what anyone says, so words lie over them", async () => {
  const from = await read("renderer.ts"), cloud = from.indexOf("drawTypingCloud(bubbleCtx");
  expect(cloud).toBeGreaterThan(0);
  expect(cloud).toBeLessThan(from.indexOf("p.showChat("));
});

test("the cast bar and the effects are as faint as the plate they belong to", async () => {
  const from = await read("player.ts"), start = from.indexOf("    showPlate: function"), drawn: Record<string, number> = {};
  const js = new Bun.Transpiler({ loader: "ts" }).transformSync(`globalThis.__plate = {\n${from.slice(start, from.indexOf("\n    },", start) + 7)}\n};`);
  const see = (what: string) => (on: any) => { drawn[what] = on.globalAlpha; };
  new Function("headOver", "worldZoom", "plateOver", "plateRows", "drawOverheadPlate", "drawHeadEffects", "cache", js)(() => 20, () => 1, () => 60, () => ({ cast: 10 }), () => undefined, see("effects"), { spells: {} });
  const context = { globalAlpha: 1, kept: 1, save() { this.kept = this.globalAlpha; }, restore() { this.globalAlpha = this.kept; } };
  Object.assign((globalThis as any).__plate, { showCastbar: see("cast"), shownEffects: () => [] }).showPlate(context, 0, 0, { bar: true, cast: true, clear: 0.5 });
  expect(drawn).toEqual({ cast: 0.5, effects: 0.5 });
  expect(context.globalAlpha).toBe(1);
  // (neither of them sets a strength of its own)
  for (const file of ["castbar.ts", "platebars.ts", "overheadeffects.ts"]) expect(await read(file)).not.toContain("globalAlpha");
});

test("the clouds of those who type are drawn before the plates, so the health information lies over them", async () => {
  const from = await read("renderer.ts"), cloud = from.indexOf("drawTypingCloud(bubbleCtx"), plates = from.indexOf("of takePlates()");
  expect(plates).toBeGreaterThan(cloud);
});

test("what players and NPCs say is drawn after every plate, so no plate covers it", async () => {
  const from = await read("renderer.ts"), plates = from.indexOf("of takePlates()");
  for (const said of [".showChat(", ".dialogue("]) expect(from.indexOf(said)).toBeGreaterThan(plates);
});

test("all that is said, named and marked over the heads and at the feet is drawn over the light, so night does not darken it", async () => {
  const from = await read("renderer.ts"), start = from.indexOf("const drawOverHeads ="), lit = from.indexOf("world.show(skylight(");
  const over = from.slice(start, from.indexOf("\n  };", start));
  for (const what of ["drawFloatingTexts(", ".showDamageNumbers(", ".dialogue(", "drawTypingCloud(", ".showChat(", "drawTargetArrow(", "takePlates()"]) {
    expect(over).toContain(what);
    expect(from.split(what).length).toBe(over.split(what).length);
  }
  expect(from.indexOf("drawOverHeads(ctx)")).toBeGreaterThan(lit);
  expect(from.indexOf("drawSignsOn(world")).toBeGreaterThan(lit);
});

test("the letters at the feet and the marks of quests are drawn with the character, under who stands in front, and unlit", async () => {
  for (const file of ["player.ts", "npc.ts", "creature.ts", "spirithealer.ts"]) expect(await read(file)).toContain("drawSign(");
  (globalThis as any).window ??= { devicePixelRatio: 1 };
  (globalThis as any).localStorage ??= { getItem: () => null, setItem: () => {} };
  const { drawSign, signsWait, takeSigns } = await import("../webserver/public/js/core/overheadplate");
  const done: string[] = [], on = (unlit?: (draw: () => void) => boolean) => ({ globalAlpha: 1, save() {}, restore() {}, ...(unlit ? { unlit } : {}) }) as any;
  const draw = (what: string) => (context: any) => { done.push(`${what} ${context.globalAlpha}`); };
  drawSign(on((later) => { done.push("unlit"); later(); return true; }), {}, 10, 0.5, draw("scene"));
  drawSign(on(), {}, 10, 1, draw("2D"));
  expect(done).toEqual(["unlit", "scene 0.5", "2D 1"]);
  expect(signsWait()).toBe(false);
  // (a ghost's, on a layer of its own, wait for the light)
  drawSign(on(() => false), {}, 10, 1, draw("ghost"));
  expect(done.length).toBe(3);
  for (const sign of takeSigns()) sign.draw(on());
  expect(done[3]).toBe("ghost 1");
});

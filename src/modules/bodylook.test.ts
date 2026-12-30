import { expect, test } from "bun:test";
import { bodyNow, bodyOf, eyesOfAll } from "../webserver/public/js/core/bodylook.ts";
import { eyesIn } from "../webserver/public/js/core/bodyeyes.ts";
import { crowdShare, smokeReach, wispAt, wispsOf } from "../webserver/public/js/core/bodysmoke.ts";
import { anyUnder, glowsUnder, queueGlow, setGlowing, takeGlows } from "../webserver/public/js/core/glowqueue.ts";
import { cleanEntry, entryErrors, type EffectTypeRule } from "../webserver/public/js/core/effectrules.ts";

const shade = { color: "#201040", strength: 60, transparency: 20 };

const none = { edge: "", edge_strength: 0 };

test("effects that run make one body: the newest color and edge, and the greatest transparency", () => {
  expect(bodyOf([{ particles: [] }], 0)).toBeNull();
  expect(bodyOf(undefined, 0)).toBeNull();
  const ghost = { color: "", strength: 0, transparency: 50 };
  expect(bodyOf([{ body: shade, endTime: Infinity }, { body: ghost, endTime: 100 }], 50)).toEqual({ ...shade, transparency: 50, ...none });
  expect(bodyOf([{ body: shade, endTime: Infinity }, { body: ghost, endTime: 100 }], 200)).toEqual({ ...shade, ...none });
  expect(bodyOf([{ body: shade }, { body: { color: "#ff0000", strength: 30, transparency: 0 } }], 0)).toEqual({ color: "#ff0000", strength: 30, transparency: 20, ...none });
  const rim = { color: "", strength: 0, transparency: 0, edge: "#7a3fe0", edge_strength: 40 };
  expect(bodyOf([{ body: shade }, { body: rim }], 0)).toEqual({ ...shade, edge: "#7a3fe0", edge_strength: 40 });
});

test("a body comes and goes over a moment, and one that arrives with it has it at once", () => {
  const host = {};
  expect(bodyNow(host, null, 0)).toBeNull();
  expect(bodyNow(host, shade, 0)).toMatchObject({ color: [32, 16, 64], tint: 0.6, clear: 0.2, rim: 0 });
  const leaving = bodyNow(host, null, 1000)!;
  expect(leaving.tint).toBeCloseTo(0.6);
  expect(bodyNow(host, null, 1175)!.tint).toBeCloseTo(0.3);
  expect(bodyNow(host, null, 1350)).toBeNull();
});

/** Always the same dice, so that the smoke is. */
function dice(): () => number {
  let state = 7;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

test("one who stands is wrapped in smoke from the first moment, which moves and never bursts", () => {
  const host = {}, random = dice();
  const covers = (now: number) => wispsOf(host, 0, 0, now, 1, random).reduce((sum, w) => sum + wispAt(w, now).left, 0);
  let before = covers(0);
  expect(before).toBeGreaterThan(6);
  for (let now = 16; now < 6000; now += 16) {
    const covered = covers(now);
    expect(Math.abs(covered - before)).toBeLessThan(before * 0.12);
    before = covered;
    for (const w of wispsOf(host, 0, 0, now, 1, random)) expect(Math.abs(wispAt(w, now).x)).toBeLessThan(18);
  }
  const wisps = [...wispsOf(host, 0, 0, 6000, 1, random)].filter((w) => 6000 - w.since < 400);
  for (const w of wisps) expect(wispAt(w, 6200).y).toBeLessThan(wispAt(w, 6000).y);
});

test("in a crowd each has less smoke, and all of it again when the crowd is gone", () => {
  const crowd = Array.from({ length: 20 }, () => ({}));
  for (let now = 100000; now < 101200; now += 100) for (const host of crowd) crowdShare(host, now);
  expect(crowdShare(crowd[0]!, 101200)).toBeCloseTo(0.25);
  for (let now = 101300; now < 102700; now += 100) crowdShare(crowd[0]!, now);
  expect(crowdShare(crowd[0]!, 102700)).toBe(1);
});

test("one who walks leaves the smoke on the way, and a warp leaves none", () => {
  const host = {}, random = dice();
  for (let now = 0; now <= 1600; now += 16) wispsOf(host, now * 0.15, 0, now, 1, random);
  const places = wispsOf(host, 240, 0, 1600, 1, random).map((w) => wispAt(w, 1600).x);
  expect(Math.min(...places)).toBeLessThan(190);
  expect(Math.max(...places)).toBeLessThan(262);
  // when they stop, nothing flies on ahead of them
  for (let now = 1616; now < 2600; now += 16) for (const w of wispsOf(host, 240, 0, now, 1, random)) expect(wispAt(w, now).x).toBeLessThan(258);
  // and on the way it is thickest at the body
  expect(places.filter((x) => x > 200).length).toBeGreaterThan(places.filter((x) => x < 160).length);
  for (const w of wispsOf(host, 2000, 0, 1616, 1, random)) expect(wispAt(w, 1616).x).toBeGreaterThan(1980);
});

test("a turn leaves the smoke of the way before where it is", () => {
  for (const [tx, ty] of [[0, 1], [-1, 0], [Math.SQRT1_2, Math.SQRT1_2]] as const) {
    const host = {}, random = dice();
    let x = 0, y = 0, now = 0;
    for (let i = 0; i < 90; i++) wispsOf(host, x += 2.4, y, now += 16, 1, random);
    const before = new Map([...wispsOf(host, x, y, now, 1, random)].map((w) => [w, [w.x, w.y]] as const));
    for (let i = 0; i < 24; i++) wispsOf(host, x += 2.4 * tx, y += 2.4 * ty, now += 16, 1, random);
    const after = wispsOf(host, x, y, now, 1, random), old = after.filter((w) => before.has(w));
    expect(old.length).toBeGreaterThan(10);
    for (const w of old) expect(Math.hypot(w.x - before.get(w)![0]!, w.y - before.get(w)![1]!)).toBeLessThan(8);
    // and new smoke goes along with the body on its new way
    expect(after.filter((w) => !before.has(w) && Math.hypot(w.x - x, w.y - y) < 32).length).toBeGreaterThan(30);
  }
});

test("a color in an effect may be left out, and is checked when it is there", () => {
  const rule: EffectTypeRule = { type: "visual", label: "Visual", summary: "", fields: [{ key: "body_color", kind: "color", label: "Color", hint: "", initial: "" }] };
  const checks = { path: "effects", max: 5, words: { one: "effect", owner: "spell" }, particles: [], spells: [] };
  expect(cleanEntry(rule, { type: "visual", body_color: "" })).toEqual({ type: "visual", value: 0 });
  expect(cleanEntry(rule, { type: "visual", body_color: "#112233" })).toMatchObject({ body_color: "#112233" });
  expect(entryErrors([rule], [{ type: "visual", body_color: "" }], checks)).toEqual({});
  expect(Object.keys(entryErrors([rule], [{ type: "visual", body_color: "blue" }], checks))).toEqual(["effects.0.body_color"]);
});

test("the reach of the smoke takes in every wisp, and there is none without smoke", () => {
  const host = {};
  expect(smokeReach(host, 0)).toBeNull();
  for (let t = 0; t <= 500; t += 16) wispsOf(host, t / 5, 0, 1000 + t);
  const [left, top, right, bottom] = smokeReach(host, 1500)!;
  for (const w of wispsOf(host, 500 / 5, 0, 1500)) {
    const { x, y, size } = wispAt(w, 1500);
    expect(x - size / 2 > left && x + size / 2 < right && y - size / 2 > top && y + size / 2 < bottom).toBe(true);
  }
  // long not drawn: it has none until it is again
  expect(smokeReach(host, 5000)).toBeNull();
});

test("the glow of a character is told from what glows in the world", () => {
  setGlowing(true);
  takeGlows();
  const at = {} as DOMMatrix, picture = {} as CanvasImageSource;
  queueGlow(at, picture, 0, 0, 1, 1, 1);
  expect(anyUnder()).toBe(false);
  glowsUnder(true);
  queueGlow(at, picture, 0, 0, 1, 1, 1);
  glowsUnder(false);
  queueGlow(at, picture, 0, 0, 1, 1, 1);
  expect(anyUnder()).toBe(true);
  expect(takeGlows().map((g) => !!g.under)).toEqual([false, true, false]);
  expect(anyUnder()).toBe(false);
});

test("burning eyes come from the newest look that has them, and grow in", () => {
  const eyes = { color: "", strength: 0, transparency: 0, eyes: "#54f028", eyes_strength: 100 };
  expect(bodyOf([{ body: eyes }, { body: shade }], 0)).toEqual({ ...shade, ...none, eyes: "#54f028", eyes_strength: 100 });
  const host = {};
  bodyNow(host, shade, 0);
  expect(bodyNow(host, eyes, 1000)).toMatchObject({ eyes: [84, 240, 40], burn: 0 });
  expect(bodyNow(host, eyes, 1350)).toMatchObject({ burn: 1 });
});

test("the eyes are what is light and cold in a head, each with its middle, and none under a helmet", () => {
  const width = 16, height = 4, head = new Uint8ClampedArray(width * height * 4), helmet = new Uint8ClampedArray(head.length);
  const put = (x: number, y: number, color: number[]) => head.set([...color, 255], (y * width + x) * 4);
  for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) put(x, y, [250, 182, 159]);
  put(2, 1, [187, 197, 219]);
  put(3, 1, [162, 174, 205]);
  put(12, 1, [187, 197, 219]);
  // (a dark lash is not an eye)
  put(12, 0, [69, 57, 72]);
  const eyes = eyesIn(head, width, height)!;
  expect(eyes.pixels).toHaveLength(3);
  expect(eyes.middles).toEqual([[3, 1.5], [12.5, 1.5]]);
  helmet[(1 * width + 12) * 4 + 3] = 255;
  expect(eyesIn(head, width, height, helmet)!.middles).toEqual([[3, 1.5]]);
  helmet.fill(255);
  expect(eyesIn(head, width, height, helmet)).toBeNull();
});

test("the eyes are found in the head's own picture and lie where the head does, less what covers them", () => {
  const head = { name: "head" }, hood = { name: "hood" }, size = 8, asked: unknown[] = [];
  const blank = () => new Uint8ClampedArray(size * size * 4), face = blank(), cloth = blank();
  for (const [x, y] of [[1, 4], [6, 4]]) face.set([120, 180, 255, 255], (y! * size + x!) * 4);
  // (the hood lies one px further right, over the right eye)
  cloth[(4 * size + 5) * 4 + 3] = 255;
  const read = (image: unknown) => { asked.push(image); return image === head ? face : cloth; };
  const at = (image: unknown, x: number, own = {}): any => ({ image, x, y: 10, width: size, height: size, ...own });
  expect(eyesOfAll([at({}, 0), at(head, 20, { head: true })], 16, 6, read)!.middles).toEqual([[5.5, 8.5], [10.5, 8.5]]);
  expect(asked).toEqual([head]);
  expect(eyesOfAll([at(head, 20, { head: true }), at(hood, 21)], 16, 6, read)!.middles).toEqual([[5.5, 8.5]]);
  expect(eyesOfAll([at(hood, 21)], 16, 6, read)).toBeNull();
});

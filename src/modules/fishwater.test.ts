import { beforeEach, expect, test } from "bun:test";

/** What was painted last: each picture's pixels, and how many times one was. */
let pictures: { data: Uint8ClampedArray; paints: number }[] = [];
let shown: any[] = [];
(globalThis as any).document ??= {};
const { createElement } = document as any;
function canvas(): any {
  const picture = { data: new Uint8ClampedArray(0), paints: 0 }, pen = {
    createImageData: (width: number, height: number) => ({ data: (picture.data = new Uint8ClampedArray(width * height * 4)), width, height }),
    putImageData: () => { picture.paints++; },
  };
  pictures.push(picture);
  return { width: 0, height: 0, getContext: () => pen, picture };
}
const pen: any = { save() {}, restore() {}, drawImage: (image: any, x: number, y: number) => shown.push({ picture: image.picture, x, y }) };

async function water() {
  (document as any).createElement = (name: string, ...more: any[]) => (name === "canvas" ? canvas() : createElement?.call(document, name, ...more));
  return import("../webserver/public/js/core/fishwater");
}
const lake = () => () => true;
/** How far from the middle of its picture a wave is seen. */
function reach(data: Uint8ClampedArray): number {
  let far = 0;
  for (let k = 0; k < data.length / 4; k++) if (data[k * 4 + 3]! > 1) far = Math.max(far, Math.abs((k % 240) - 120), Math.abs(Math.floor(k / 240) - 120));
  return far;
}

beforeEach(async () => { (await water()).clearWater(); shown = []; });

test("a wave spreads from where the water is touched, and the water is level again after a while", async () => {
  const { pokeWater, stepAndDrawWater, waterActive } = await water();
  pokeWater(500, 500, 9, 1.4, lake);
  const seen: number[] = [];
  for (let n = 0; n < 60; n++) {
    shown = [];
    stepAndDrawWater(pen, 1 / 40, () => false);
    if (n % 20 === 19) seen.push(reach(shown[0].picture.data));
  }
  expect(seen[0]).toBeGreaterThan(10);
  expect(seen[1]).toBeGreaterThan(seen[0]!);
  expect(seen[2]).toBeGreaterThan(seen[1]!);
  for (let n = 0; n < 40 * 20; n++) stepAndDrawWater(pen, 1 / 40, () => false);
  expect(waterActive()).toBe(false);
});

test("the water is painted as often as it moves, not as often as the screen is drawn", async () => {
  const { pokeWater, stepAndDrawWater } = await water();
  pokeWater(500, 500, 9, 1.4, lake);
  stepAndDrawWater(pen, 1 / 40, () => true);
  const { picture } = shown[0], before = picture.paints;
  for (let n = 0; n < 144; n++) stepAndDrawWater(pen, 1 / 144, () => true);
  expect(shown.length).toBe(145);
  expect(picture.paints - before).toBeGreaterThanOrEqual(39);
  expect(picture.paints - before).toBeLessThanOrEqual(41);
});

test("several waters are not all worked out in one frame, and none falls behind", async () => {
  const { pokeWater, stepAndDrawWater } = await water();
  for (let n = 0; n < 4; n++) pokeWater(500 + n * 1000, 500, 9, 1.4, lake);
  const paints = () => new Map(shown.map((s) => [s.x, s.picture.paints as number]));
  for (let n = 0; n < 20; n++) { shown = []; stepAndDrawWater(pen, 1 / 144, () => true); }
  const from = paints();
  let before = from, most = 0;
  for (let n = 0; n < 144; n++) {
    shown = [];
    stepAndDrawWater(pen, 1 / 144, () => true);
    const now = paints();
    most = Math.max(most, [...now].filter(([x, paints]) => paints !== before.get(x)).length);
    before = now;
  }
  expect(from.size).toBe(4);
  expect(most).toBeLessThanOrEqual(2);
  for (const [x, paints] of before) expect(Math.abs(paints - from.get(x)! - 40)).toBeLessThanOrEqual(1);
});

test("no wave is seen on land, or runs over it", async () => {
  const { pokeWater, stepAndDrawWater } = await water();
  pokeWater(500, 500, 9, 1.4, () => (x: number) => x < 530);
  for (let n = 0; n < 50; n++) { shown = []; stepAndDrawWater(pen, 1 / 40, () => true); }
  const { picture, x } = shown[0];
  for (let k = 0; k < 240 * 240; k++) if (x + ((k % 240) + 0.5) * 1.5 >= 530) expect(picture.data[k * 4 + 3]).toBe(0);
});

test("whoever walks through water gets no new pictures once there are enough, and none shows waves of where it was before", async () => {
  const { pokeWater, stepAndDrawWater } = await water();
  const walk = (from: number) => {
    for (let n = 0; n < 400; n++) { pokeWater(500, from + n * 4, 7, 1.4, lake); shown = []; stepAndDrawWater(pen, 1 / 60, () => false); }
  };
  walk(0);
  const made = pictures.length;
  walk(10_000);
  expect(pictures.length).toBe(made);
  pokeWater(50_000, 50_000, 9, 1.4, lake);
  // (the others may be moved on before it)
  let fresh: any;
  for (let n = 0; n < 20 && !fresh; n++) { shown = []; stepAndDrawWater(pen, 1 / 144, () => false); fresh = shown.find((s) => s.x > 40_000); }
  expect(fresh.picture.paints).toBeGreaterThan(0);
  expect(reach(fresh.picture.data)).toBeLessThan(8);
});

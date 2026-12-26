import { afterAll, beforeAll, expect, test } from "bun:test";
import { drawSmoke, wispsOf } from "../webserver/public/js/core/bodysmoke.ts";
import { partTrail, tilesIn, type StandingTile, type Stands } from "../webserver/public/js/core/smokedepth.ts";

// The smoke left on the way stays at the depth of the ground it was left on, wherever the character has gone since.

const COLORS = { dark: [0, 0, 0], light: [1, 1, 1], light2: [2, 2, 2] } as const, TILE = { w: 32, h: 32 };
const pen = (): any => ({ canvas: {}, globalAlpha: 1, drawn: 0, getTransform: () => ({}), drawImage() { this.drawn++; }, putImageData() {}, createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) });
const had = (globalThis as any).document;
beforeAll(() => { (globalThis as any).document = { createElement: () => ({ width: 0, height: 0, getContext: pen }) }; });
afterAll(() => { (globalThis as any).document = had; });

/** One who has run from y = 0 to `to`, drawn at each step; the line it is sorted by is 3 px under its soles. */
function run(to: number) {
  const host = {}, step = Math.sign(to) * 3;
  let now = 1000, y = 0;
  const part = (others: Stands[] = [], tiles: StandingTile[] = []) => partTrail(host, y + 3, now, others, () => tiles, TILE);
  for (part(); Math.abs(y) < Math.abs(to); y += step, now += 16) { part(); drawSmoke(pen(), host, COLORS, now, 0, y, 1, false); }
  y -= step;
  now -= 16;
  return { host, part, y, wisps: () => wispsOf(host, 0, y, now) };
}
const tree = (foot: number): StandingTile[] => [{ gid: 5, x: -16, y: foot - 64, foot }, { gid: 6, x: -16, y: foot - 32, foot }];

test("with nothing between the two, all of the smoke is drawn with its character", () => {
  const { part, wisps } = run(-90);
  expect(part()).toEqual([]);
  expect(part([{ x: 0, feet: 200 }], tree(300))).toEqual([]);
  expect(wisps().some((w) => w.apart)).toBe(false);
});

test("run up behind a tree, what was left in front of it stays in front of it", () => {
  const { part, wisps } = run(-90), [group, ...more] = part([], tree(-40));
  expect(more).toEqual([]);
  expect(group!.over).toBe(true);
  expect(group!.hiding).toEqual([]);
  expect(group!.wisps.every((w) => w.ground + 3 >= -41 && w.apart)).toBe(true);
  // (the rest is hidden with the character)
  expect(wisps().filter((w) => !w.apart).length).toBeGreaterThan(10);
});

test("run down in front of a tree, what was left behind it stays hidden by it", () => {
  const { part } = run(90), [group] = part([], tree(40));
  expect(group!.over).toBe(false);
  expect(group!.hiding).toEqual(tree(40));
  expect(group!.feet).toBeLessThan(41);
});

test("one who stands between the two is between them", () => {
  for (const to of [-90, 90]) {
    const { part } = run(to), line = to / 2, [group] = part([{ x: 0, feet: line }]);
    expect(group!.over).toBe(false);
    expect(Math.sign(group!.feet - line)).toBe(-Math.sign(to));
  }
  expect(run(-90).part([{ x: 80, feet: -45 }])).toEqual([]);
});

test("in the next frame it is looked at anew", () => {
  const { part, wisps } = run(-90);
  part([], tree(-40));
  part();
  expect(wisps().some((w) => w.apart)).toBe(false);
});

test("a stack of tiles has one foot, also across the border of two chunks; what is over all stands in front of all", () => {
  const cuts = [{ key: 2, player: true }, { key: 3 }];
  const chunk = (sorted: number[], roof: number[]) => ({ width: 2, height: 2, layers: [{ name: "Ground", zIndex: 0, data: [9, 9, 9, 9] }, { name: "Trees", zIndex: 2.5, data: sorted }, { name: "Roof", zIndex: 4, data: roof }, { name: "Collision", zIndex: 2.5, data: [1, 1, 1, 1] }] });
  const map = { chunkSize: 2, tilewidth: 32, tileheight: 32, layerCuts: cuts, loadedChunks: new Map([["0-0", chunk([0, 0, 5, 0], [0, 7, 0, 0])], ["0-1", chunk([6, 0, 0, 8], [0, 0, 0, 0])]]) };
  expect(tilesIn(map, 0, 0, 63, 127)).toEqual([
    { gid: 5, x: 0, y: 32, foot: 96 }, { gid: 7, x: 32, y: 0, foot: Infinity }, { gid: 6, x: 0, y: 64, foot: 96 }, { gid: 8, x: 32, y: 96, foot: 128 },
  ]);
  expect(tilesIn(map, 0, 96, 31, 127)).toEqual([]);
  expect(tilesIn(null, 0, 0, 10, 10)).toEqual([]);
});

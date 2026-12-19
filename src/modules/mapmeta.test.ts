import { afterAll, beforeEach, expect, test } from "bun:test";
// mapmeta.ts keeps maps in localStorage: a plain stand-in.
const page = globalThis as any;
const realStorage = page.localStorage;
const store = new Map<string, string>();
page.localStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, String(value)),
  removeItem: (key: string) => void store.delete(key),
};
const meta = await import("../webserver/public/js/core/mapmeta");

afterAll(() => {
  page.localStorage = realStorage;
});

beforeEach(() => store.clear());

const full = { name: "overworld", spawnX: 10, spawnY: 20, direction: "up", metaHash: "h1", width: 100, warps: { a: 1 } };

test("a map sent whole is kept and named for the next AUTH", () => {
  expect(meta.wholeLoadMap(full)).toBe(full);
  expect(meta.heldMapHashes()).toEqual({ overworld: "h1" });
});

test("a map sent as its spawn only is made whole from what was kept, with the new spawn", () => {
  meta.wholeLoadMap(full);
  const whole = meta.wholeLoadMap({ name: "overworld", spawnX: 30, spawnY: 40, direction: "left", metaHash: "h1", cached: true });
  expect(whole).toMatchObject({ name: "overworld", width: 100, warps: { a: 1 }, spawnX: 30, spawnY: 40, direction: "left" });
  expect(whole.cached).toBeUndefined();
});

test("a LOAD_MAP with no hash (an older node) is left as it is", () => {
  const old = { name: "overworld", spawnX: 1, spawnY: 2 };
  expect(meta.wholeLoadMap(old)).toBe(old);
  expect(meta.heldMapHashes()).toEqual({});
});

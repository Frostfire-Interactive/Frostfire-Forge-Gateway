import { expect, test } from "bun:test";
import { held, put, type LootLine } from "../webserver/public/js/core/lootlines";

test("what the server says a player got is a row, and nothing is none", () => {
  expect(held({ itemName: "Bone", quantity: 2, quality: "rare", icon: "bone" })).toEqual({ name: "Bone", quantity: 2, quality: "rare", icon: "bone", copper: 0 });
  expect(held({ itemName: "Bone" })).toEqual({ name: "Bone", quantity: 1, quality: "common", icon: null, copper: 0 });
  expect(held({ copper: 120 })?.copper).toBe(120);
  expect(held({ copper: 0 })).toBeNull();
  expect(held(null)).toBeNull();
});

test("more of the same item, and more money, go into the row there is", () => {
  const shown: LootLine[] = [held({ itemName: "Bone", quantity: 2 })!], waiting: LootLine[] = [];
  expect(put(held({ itemName: "Bone", quantity: 3 })!, shown, waiting)).toBe(shown[0]!);
  expect(shown[0]!.quantity).toBe(5);
  put(held({ copper: 40 })!, shown, waiting);
  put(held({ copper: 60 })!, shown, waiting);
  expect(waiting.map((line) => line.copper)).toEqual([100]);
});

test("an item of another quality, and money beside an item, have rows of their own", () => {
  const shown: LootLine[] = [held({ itemName: "Bone", quality: "common" })!], waiting: LootLine[] = [];
  put(held({ itemName: "Bone", quality: "epic" })!, shown, waiting);
  put(held({ copper: 5 })!, shown, waiting);
  expect(waiting).toHaveLength(2);
  expect(shown[0]!.quantity).toBe(1);
});

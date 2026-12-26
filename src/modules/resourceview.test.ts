import { expect, test } from "bun:test";
import { MOST_PIPS, resourceView } from "../webserver/public/js/core/resourceview.ts";

test("a small resource is pips, a large one a bar", () => {
  expect(resourceView({ name: "Dough", value: 2, max: 3, color: "#ffaa00" }))
    .toEqual({ name: "Dough", text: "2 / 3", color: "#ffaa00", pips: [true, true, false], share: 2 / 3 });
  expect(resourceView({ name: "Dough", value: 0, max: MOST_PIPS, color: "#fff" })?.pips).toHaveLength(MOST_PIPS);
  expect(resourceView({ name: "Dough", value: 50, max: 100, color: "#fff" })).toMatchObject({ pips: null, share: 0.5 });
});

test("nothing to show without a resource, and a value stays within it", () => {
  expect(resourceView(null)).toBeNull();
  expect(resourceView({ name: "Dough", value: 1, max: 0, color: "#fff" })).toBeNull();
  expect(resourceView({ name: "Dough", value: 9, max: 5, color: "red; x" })).toMatchObject({ text: "5 / 5", color: "#fff1da" });
  expect(resourceView({ name: "Dough", value: -1, max: 5, color: "#fff" })?.text).toBe("0 / 5");
});

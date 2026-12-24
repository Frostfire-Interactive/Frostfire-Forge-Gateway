import { expect, test } from "bun:test";
import { fittedSize, SMALLEST_NAME } from "../webserver/public/js/core/fittext";

test("a name that fits keeps its size", () => {
  expect(fittedSize(12, 86, 86)).toBeNull();
  expect(fittedSize(12, 0, 100)).toBeNull();
  expect(fittedSize(NaN, 86, 100)).toBeNull();
});

test("a longer name shrinks to its room, no further than the smallest, and never grows", () => {
  expect(fittedSize(12, 86, 103)).toBe(10);
  expect(fittedSize(12, 86, 400)).toBe(SMALLEST_NAME);
  expect(fittedSize(6, 86, 400)).toBe(6);
});

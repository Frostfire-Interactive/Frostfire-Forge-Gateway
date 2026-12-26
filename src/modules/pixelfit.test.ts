import { expect, test } from "bun:test";
import { covered, wholeScale } from "../webserver/public/js/core/pixelfit.ts";

test("a canvas has a px for each px of the screen it covers, wherever it lies", () => {
  expect(covered(102.39, 230.39, 1)).toBe(128);
  expect(covered(10.4, 20.6, 1)).toBe(11);
  expect(covered(10.4, 20.6, 1.5)).toBe(15);
  expect(covered(5, 5, 1)).toBe(1);
});

test("art is drawn at a whole scale, near what was wanted", () => {
  expect([2, 1.6, 1.4, 1.5, 0.3, 3.2].map(wholeScale)).toEqual([2, 2, 1, 2, 1, 3]);
});

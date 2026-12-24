import { expect, test } from "bun:test";
import { cameraHeight, hotbarCover } from "../webserver/public/js/core/hotbarcover";

// The hotbar covers the bottom of the screen on every device. The camera stops at a map's edges, so no black shows past them;
// only a map smaller than the screen is moved up from behind the hotbar.

test("the screen under the hotbar's top is covered", () => {
  expect(hotbarCover({ top: 890, height: 110 }, 1000)).toBe(110);
});

test("a hidden hotbar covers nothing", () => {
  expect(hotbarCover({ top: 0, height: 0 }, 1000)).toBe(0);
  expect(hotbarCover(undefined, 1000)).toBe(0);
  expect(hotbarCover({ top: 1200, height: 110 }, 1000)).toBe(0);
});

test("never more than half the screen, whatever is measured", () => {
  expect(hotbarCover({ top: 100, height: 900 }, 1000)).toBe(500);
});

test("the camera stops at both edges of a map larger than the view, whatever the hotbar covers", () => {
  expect(cameraHeight(5300, 5312, 1000, 110)).toBe(4812);
  expect(cameraHeight(20, 5312, 1000, 110)).toBe(500);
  expect(cameraHeight(2000, 5312, 1000, 110)).toBe(2000);
  expect(cameraHeight(990, 1000, 1000, 110)).toBe(500);
});

test("a map smaller than the view stands above the hotbar", () => {
  expect(cameraHeight(100, 600, 1000, 110)).toBe(355);
  // it fits the screen but not the part above the hotbar: the view moves with the player, as far as the hotbar's height
  expect(cameraHeight(0, 950, 1000, 110)).toBe(500);
  expect(cameraHeight(940, 950, 1000, 110)).toBe(560);
});

test("in a house the view goes on past the lower wall, so nobody there stands behind the hotbar", () => {
  // taller than a phone's view: the lower edge comes to a stop above the hotbar
  expect(cameraHeight(1190, 1200, 800, 110, true)).toBe(910);
  expect(cameraHeight(20, 1200, 800, 110, true)).toBe(400);
  expect(cameraHeight(600, 1200, 800, 110, true)).toBe(600);
  // smaller than the view: centered above the hotbar as before
  expect(cameraHeight(100, 600, 1000, 110, true)).toBe(355);
});

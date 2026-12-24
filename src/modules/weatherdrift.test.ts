import { describe, expect, test } from "bun:test";
import { cameraShift, wrapped } from "../webserver/public/js/core/weatherdrift.ts";

describe("cameraShift", () => {
  test("is the camera's way at the zoom, so what falls stays over the ground", () => {
    expect(cameraShift(4, -2, 1.5, 500)).toEqual({ x: 6, y: -3 });
  });

  test("a jump, or a camera that is not a number yet, carries nothing", () => {
    expect(cameraShift(5000, 0, 1, 500)).toEqual({ x: 0, y: 0 });
    expect(cameraShift(NaN, 0, 1, 500)).toEqual({ x: 0, y: 0 });
  });
});

describe("wrapped", () => {
  test("leaves what is inside, and brings the rest in on the other side", () => {
    expect(wrapped(10, 0, 100)).toBe(10);
    expect(wrapped(-10, 0, 100)).toBe(90);
    expect(wrapped(110, 0, 100)).toBe(10);
    expect(wrapped(-60, -50, 150)).toBe(140);
  });
});

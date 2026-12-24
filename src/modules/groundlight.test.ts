import { expect, test } from "bun:test";
import { groundLight, LIGHT_STOPS } from "../webserver/public/js/core/groundlight";

test("a glowing particle lights the ground, whether or not it can be seen itself", () => {
  const crystal = { size: 20, glow_intensity: 4.5, glow_radius: 10, opacity: 0 };
  const light = groundLight(crystal, 2)!;
  expect(light.radius).toBe(40);
  expect(light.strength).toBeCloseTo(0.36);
  // With no radius of its own the light is sized from the particle, and a strong glow stops at 0.7.
  expect(groundLight({ size: 20, glow_intensity: 50, glow_radius: 0 }, 1)).toEqual({ radius: 60, strength: 0.7 });
});

test("a tiny particle and a weak glow light nothing", () => {
  expect(groundLight({ size: 1, glow_intensity: 4.5, glow_radius: 10 }, 2)).toBeNull();
  expect(groundLight({ size: 20, glow_intensity: 0.9, glow_radius: 10 }, 2)).toBeNull();
  expect(groundLight({ size: 20, glow_intensity: 0 }, 1)).toBeNull();
});

test("a light fades to nothing at its edge", () => {
  expect(LIGHT_STOPS[LIGHT_STOPS.length - 1]).toEqual([1, 0]);
});

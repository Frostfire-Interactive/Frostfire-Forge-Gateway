import { expect, test } from "bun:test";
import { dropLook, lookOn } from "../webserver/public/js/core/effectparticles.ts";
import { normalizeParticle } from "../webserver/public/js/core/particleregistry.ts";

const eyes = normalizeParticle({ name: "eyes", localposition: { x: 1, y: 2 }, directions: { up: null, left: { x: -4, y: "-9" } } });
const looks = [eyes];
const player = (): any => ({ layeredAnimation: { currentAnimationName: "walk_left" } });

test("directions come through, and are none when there are none", () => {
  expect(eyes.directions).toEqual({ up: null, left: { x: -4, y: -9 } });
  expect(normalizeParticle({ name: "a" }).directions).toBeNull();
  expect(normalizeParticle({ name: "a", directions: {} }).directions).toBeNull();
});

test("a look is where its wearer is drawn and faces as they do", () => {
  const wearer = player();
  const source = lookOn(wearer, 10, 20, looks)!;
  expect([source.position, source.facing, source.particles]).toEqual([{ x: 10, y: 20 }, "left", [eyes]]);
  wearer.layeredAnimation.currentAnimationName = "idle_up";
  expect(lookOn(wearer, 11, 20, looks)).toBe(source);
  expect([source.position.x, source.facing]).toEqual([11, "up"]);
});

test("a look no longer wanted fades, one of someone who vanished is gone at once, and both come back", () => {
  const wearer = player();
  const source = lookOn(wearer, 0, 0, looks)!;
  source.particleArrays.eyes = [{}];
  expect(lookOn(wearer, 0, 0, null)?.live.size).toBe(0);
  source.particleArrays.eyes = [];
  expect(lookOn(wearer, 0, 0, null)).toBeNull();
  expect(lookOn(wearer, 0, 0, looks)?.live.has("eyes")).toBe(true);
  dropLook(wearer);
  expect(wearer.lookSource).toBeNull();
  expect(lookOn(wearer, 0, 0, looks)?.live.has("eyes")).toBe(true);
});

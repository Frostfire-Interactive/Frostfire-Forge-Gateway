import { describe, expect, test } from "bun:test";
import { framesOf, frameAt, roomFor } from "../webserver/public/js/core/animationframes.ts";

// The sheets as they are: the body's frames have an offset and a time each, the head's have one for all.
const body = { animations: { cast_idle: { directions: { down: { frames: [24], frameDurations: [1000], offsets: [{ x: 0, y: 10 }], loop: false } } } } };
const head = { animations: { cast_idle: { directions: { down: { frames: [2, 3], frameDuration: 1000, offset: { x: 0, y: -6 }, loop: true } } } } };

describe("the animation preview places the character as the game does", () => {
  test("an offset and a time of each frame", () => {
    expect(framesOf(body, "cast_*", "down")).toEqual([{ frame: 24, ms: 1000, x: 0, y: 10 }]);
  });

  test("one offset and one time for every frame", () => {
    expect(framesOf(head, "cast_*", "down")).toEqual([{ frame: 2, ms: 1000, x: 0, y: -6 }, { frame: 3, ms: 1000, x: 0, y: -6 }]);
  });

  test("a frame without a time of its own takes the game's", () => {
    expect(framesOf({ animations: { mine: { frames: [5] } } }, "mine", "down")).toEqual([{ frame: 5, ms: 150, x: 0, y: 0 }]);
  });

  test("frames of unequal length are each shown for their own", () => {
    const frames = [{ frame: 1, ms: 100, x: 0, y: 0 }, { frame: 2, ms: 300, x: 0, y: 0 }];
    expect([0, 99, 100, 399, 400].map((at) => frameAt(frames, at).frame)).toEqual([1, 1, 2, 2, 1]);
  });

  test("the picture has room for what is moved up and down", () => {
    expect(roomFor([framesOf(body, "cast_*", "down")!, framesOf(head, "cast_*", "down")!])).toEqual({ left: 0, top: 6, right: 0, bottom: 10 });
  });

  test("an animation the sheet lacks", () => {
    expect(framesOf(body, "mine", "down")).toBeNull();
  });
});

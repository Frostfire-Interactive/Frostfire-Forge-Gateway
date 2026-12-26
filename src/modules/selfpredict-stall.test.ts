import { expect, test } from "bun:test";
import { SelfPredictor } from "../webserver/public/js/core/selfpredict";

// Frames that take a long time (a slow computer, a tab in the background) leave few points of the walk to compare the
// engine's answers with. Several answers then fall between the same two points, or after the last one.

/** Walks right at 150 px a second with a frame each `frame` ms, the engine's walk `off` px ahead: how far apart they are at each frame. */
function apart(frame: number, off: number, each = 60): number[] {
  const p = new SelfPredictor(), found: number[] = [];
  p.start(1000, 1000, 0);
  p.advance(16, 16, null);
  const q = p.input("right", 20);
  let drawnAt = 16;
  for (let t = 20 + each; t < 12000; t += each) {
    for (; drawnAt + frame <= t; found.push(Math.abs(p.x - (1000 + off + 0.15 * (drawnAt - 20))))) p.advance(frame, (drawnAt += frame), null);
    p.answer({ seq: q, elapsed: t - 20 - 5, x: Math.round(1000 + off + 0.15 * (t - 25)), y: 1000, speed: 150, stopped: false }, t);
  }
  return found;
}

for (const frame of [7, 33, 250, 600]) {
  test(`frames of ${frame} ms: a difference to the engine is made up for once, not again and again`, () => {
    for (const off of [0, 20, 90, -60]) {
      const gaps = apart(frame, off);
      expect(Math.max(...gaps)).toBeLessThanOrEqual(Math.abs(off) + 3);
      expect(Math.max(...gaps.slice(Math.ceil(1500 / frame)))).toBeLessThanOrEqual(3);
    }
  });
}

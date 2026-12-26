import { expect, test } from "bun:test";
import { startWithin } from "../webserver/public/js/core/particlespread";

const spread = { x: 20, y: 6 };

test("a particle starts anywhere within its spread", () => {
  expect(startWithin({ spread }, null, () => 0)).toEqual({ x: -10, y: -3 });
  expect(startWithin({ spread }, { angle: 1 }, () => 0.5)).toEqual({ x: 0, y: 0 });
  expect(startWithin({}, null, () => 0.9)).toEqual({ x: 0, y: 0 });
});

test("one of a ring starts on the edge of the oval", () => {
  let last: { angle?: number } | undefined;
  for (let i = 0; i < 50; i++) {
    const at = last = startWithin({ spread, ring: true }, last);
    expect((at.x / 10) ** 2 + (at.y / 3) ** 2).toBeCloseTo(1, 6);
  }
});

test("those of a ring lie evenly around it, whichever of them are out", () => {
  const angles: number[] = [];
  let last: { angle?: number } | undefined;
  for (let i = 0; i < 500; i++) angles.push((last = startWithin({ spread, ring: true }, last)).angle!);
  for (const from of [0, 7, 133, 400]) {
    const out = angles.slice(from, from + 90).sort((a, b) => a - b);
    const gaps = out.map((a, i) => (i ? a - out[i - 1]! : a + Math.PI * 2 - out[out.length - 1]!));
    expect(Math.max(...gaps)).toBeLessThan(2 * (Math.PI * 2) / 90);
  }
});

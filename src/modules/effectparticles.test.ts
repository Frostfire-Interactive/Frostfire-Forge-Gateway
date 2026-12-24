import { expect, test } from "bun:test";
import { covers, within, type Area } from "../webserver/public/js/core/bossareas";

const area = (shape: string, size: number, width = 0): Area => ({ shape, x: 0, y: 0, angle: 0, size, width });
const FEET = 8;

test("particles over marked ground start inside its shape", () => {
  for (let i = 0; i < 400; i++) {
    const inCircle = within(area("circle", 50), 0);
    expect(Math.hypot(inCircle.x, inCircle.y - FEET)).toBeLessThanOrEqual(50.001);
    const inRing = within(area("ring", 60, 30), 0), out = Math.hypot(inRing.x, inRing.y - FEET);
    expect(out).toBeGreaterThanOrEqual(29.999);
    expect(out).toBeLessThanOrEqual(60.001);
    const inCone = within(area("cone", 80, 60), 0);
    expect(Math.abs(Math.atan2(inCone.y - FEET, inCone.x))).toBeLessThanOrEqual(Math.PI / 6 + 0.001);
    const inLine = within(area("line", 100, 20), 0);
    expect(inLine.x).toBeGreaterThanOrEqual(0);
    expect(inLine.x).toBeLessThanOrEqual(100);
    expect(Math.abs(inLine.y - FEET)).toBeLessThanOrEqual(10.001);
  }
});

test("a shape's ground is measured as it is drawn", () => {
  expect(covers(area("line", 100, 20))).toBe(2000);
  expect(covers(area("circle", 10))).toBeCloseTo(Math.PI * 100);
  expect(covers(area("cone", 10, 180))).toBeCloseTo(Math.PI * 50);
  expect(covers(area("ring", 10, 5))).toBeCloseTo(Math.PI * 75);
});

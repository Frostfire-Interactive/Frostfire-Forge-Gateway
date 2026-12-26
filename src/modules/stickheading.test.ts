import { expect, test } from "bun:test";
import { stickHeading } from "../webserver/public/js/core/stickheading.ts";

const at = (angle: number, out = 1): [number, number] => [Math.cos((angle * Math.PI) / 180) * out, Math.sin((angle * Math.PI) / 180) * out];

test("from standing, each of the eight ways is taken where it was before", () => {
  const ways: [number, string][] = [[0, "RIGHT"], [29, "RIGHT"], [31, "DOWNRIGHT"], [59, "DOWNRIGHT"], [61, "DOWN"], [119, "DOWN"], [121, "DOWNLEFT"],
    [149, "DOWNLEFT"], [151, "LEFT"], [180, "LEFT"], [-151, "LEFT"], [-149, "UPLEFT"], [-121, "UPLEFT"], [-119, "UP"], [-61, "UP"], [-59, "UPRIGHT"], [-31, "UPRIGHT"], [-29, "RIGHT"]];
  for (const [angle, way] of ways) expect(stickHeading(...at(angle), "")).toBe(way);
  expect(stickHeading(0, 0, "")).toBe("");
  expect(stickHeading(...at(0, 0.45), "")).toBe("");
});

test("a thumb that trembles at the edge between two ways walks one of them", () => {
  let way = "", turns = 0;
  for (let i = 0; i < 60; i++) {
    const next = stickHeading(...at(30 + (i % 2 ? 4 : -4)), way);
    if (way && next !== way) turns++;
    way = next;
  }
  expect(turns).toBe(0);
  // turned on for good, the other is taken
  expect(stickHeading(...at(40), "RIGHT")).toBe("DOWNRIGHT");
  expect(stickHeading(...at(-172), "LEFT")).toBe("LEFT");
  expect(stickHeading(...at(172), "LEFT")).toBe("LEFT");
});

test("a stick held just where a walk begins does not stop and go", () => {
  let way = "", stops = 0;
  for (let i = 0; i < 60; i++) {
    const next = stickHeading(...at(90, 0.5 + (i % 2 ? 0.03 : -0.03)), way);
    if (way && !next) stops++;
    way = next;
  }
  expect(stops).toBe(0);
  expect(stickHeading(...at(90, 0.3), "DOWN")).toBe("");
});

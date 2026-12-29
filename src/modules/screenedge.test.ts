import { describe, expect, test } from "bun:test";
import { edgeSpot, isUnder, type Box } from "../webserver/public/js/core/screenedge.ts";

const screen = { width: 1920, height: 1080 }, half = { x: 75, y: 30 }, margin = { x: 81, y: 44 };
const hotbar: Box = { left: 650, top: 880, right: 1270, bottom: 1070 }, chat: Box = { left: 10, top: 690, right: 580, bottom: 1070 };
const overlaps = (at: { x: number; y: number }, box: Box) => at.x + half.x > box.left && at.x - half.x < box.right && at.y + half.y > box.top && at.y - half.y < box.bottom;

describe("a marker at the edge of the screen", () => {
  test("goes to the edge where nothing is in the way", () => {
    expect(edgeSpot({ x: 960, y: 9000 }, screen, half, margin, [])).toEqual({ x: 960, y: 1036 });
    expect(edgeSpot({ x: 9000, y: 540 }, screen, half, margin, [hotbar, chat])).toEqual({ x: 1839, y: 540 });
  });

  test("stands in front of the hotbar, straight on the way to the spot", () => {
    const at = edgeSpot({ x: 960, y: 9000 }, screen, half, margin, [hotbar]);
    expect(at).toEqual({ x: 960, y: 844 });
    expect(overlaps(at, hotbar)).toBe(false);
  });

  test("clears every piece of the UI, whichever way the spot is, and stays on the screen", () => {
    const boxes = [hotbar, chat, { left: 1640, top: 10, right: 1910, bottom: 300 }, { left: 10, top: 10, right: 330, bottom: 120 }, { left: 1630, top: 310, right: 1880, bottom: 520 }];
    for (let a = 0; a < 360; a++) {
      const way = { x: Math.cos(a * Math.PI / 180), y: Math.sin(a * Math.PI / 180) };
      const at = edgeSpot({ x: 960 + way.x * 5000, y: 540 + way.y * 5000 }, screen, half, margin, boxes);
      expect([a, boxes.some((box) => overlaps(at, box))]).toEqual([a, false]);
      expect(at.x >= 80.9 && at.x <= 1839.1 && at.y >= 43.9 && at.y <= 1036.1).toBe(true);
      expect((at.x - 960) * way.y - (at.y - 540) * way.x).toBeCloseTo(0, 6);
    }
  });

  test("keeps the edge when a window covers the middle of the screen", () => {
    expect(edgeSpot({ x: 960, y: 9000 }, screen, half, margin, [{ left: 600, top: 200, right: 1300, bottom: 1075 }])).toEqual({ x: 960, y: 1036 });
  });

  test("a spot on the screen counts as out of sight under the UI", () => {
    expect([isUnder({ x: 960, y: 950 }, [hotbar]), isUnder({ x: 960, y: 700 }, [hotbar])]).toEqual([true, false]);
  });
});

import { expect, test } from "bun:test";
import { nearer, nearestInReach } from "../webserver/public/js/core/gatherreach";

const node = (id: number, x: number, reach: number) => ({ id, x, y: 0, reach });

test("the nearest node the player is in reach of: a nearer one out of its own reach is passed over", () => {
  const near = node(1, 60, 50), far = node(2, 120, 200), further = node(3, 150, 200);
  expect(nearestInReach([near, further, far], 0, 0)).toBe(far);
  expect(nearestInReach([near, far], 20, 0)).toBe(near);
  expect(nearestInReach([near], 0, 0)).toBeNull();
  expect(nearestInReach([], 0, 0)).toBeNull();
});

test("between a body and a node in reach, E takes the nearer: a tie goes to the body", () => {
  const body = { x: 30, y: 0 }, node = { x: 0, y: 20 };
  expect(nearer(body, node, 0, 0)).toBe(node);
  expect(nearer(body, node, 30, 10)).toBe(body);
  expect(nearer({ x: 10, y: 0 }, { x: 0, y: 10 }, 0, 0)).toEqual({ x: 10, y: 0 });
  expect(nearer(body, null, 0, 0)).toBe(body);
  expect(nearer(null, node, 0, 0)).toBe(node);
  expect(nearer(null, null, 0, 0)).toBeNull();
});

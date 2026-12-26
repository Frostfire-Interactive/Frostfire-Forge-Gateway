import { expect, test } from "bun:test";
import { stepsTo } from "../webserver/public/js/core/typingstep.ts";

test("only a step ends the typing bubble, not the place of one who stands", () => {
  const player = { serverPosition: { x: 100, y: 50 } };
  expect(stepsTo(player, 100, 50)).toBe(false);
  expect(stepsTo(player, 101, 50)).toBe(true);
  expect(stepsTo({}, 100, 50)).toBe(true);
});

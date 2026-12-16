import { expect, test } from "bun:test";
import { poseFor } from "../webserver/public/js/core/posefallback";

// A layer whose sheet lacks the animation a player works with is still drawn: casting, else standing or walking.

const facing = { down: {}, left: {}, right: {}, up: {}, downleft: {}, upright: {} };
const sheet = (...names: string[]) => Object.fromEntries(names.map((name) => [name, { directions: facing }]));

test("the animation itself when the sheet has it, by its direction or whole", () => {
  expect(poseFor(sheet("mine", "cast_idle"), "mine_left")).toBe("mine_left");
  expect(poseFor(sheet("mine"), "mine_upright")).toBe("mine_upright");
  expect(poseFor({ mine_left: { frames: [1] } }, "mine_left")).toBe("mine_left");
  expect(poseFor(sheet("chop_idle", "chop_walk"), "chop_walk_up")).toBe("chop_walk_up");
});

test("casting when it does not, standing or walking as the animation was, in the same direction", () => {
  const casting = sheet("idle", "walk", "cast_idle", "cast_walk");
  expect(poseFor(casting, "mine_left")).toBe("cast_idle_left");
  expect(poseFor(casting, "mine_downleft")).toBe("cast_idle_downleft");
  expect(poseFor(casting, "chop_walk_up")).toBe("cast_walk_up");
});

test("standing or walking when it cannot cast either, and nothing when it has none of them", () => {
  expect(poseFor(sheet("idle", "walk"), "mine_left")).toBe("idle_left");
  expect(poseFor(sheet("idle", "walk"), "cast_walk_up")).toBe("walk_up");
  expect(poseFor(sheet("swim"), "mine_left")).toBeNull();
  expect(poseFor({}, "mine_left")).toBeNull();
});

test("a sheet without one of the plain poses keeps what it was drawn in: a rider is not shown casting", () => {
  for (const name of ["idle_down", "walk_down", "mount_idle_down"]) expect(poseFor(sheet("cast_idle", "cast_walk"), name)).toBeNull();
});

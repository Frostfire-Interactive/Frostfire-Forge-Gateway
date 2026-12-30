import { expect, test } from "bun:test";
import { hoverLook, hoverOver } from "../webserver/public/js/core/hoverlight";
import { PLAIN } from "../webserver/public/js/core/bodylook";

test("the player under the mouse is brighter, with a faint edge, which comes and goes over a moment", () => {
  const player = {}, other = {};
  expect(hoverLook(player, null, 0)).toBeNull();
  hoverOver(player, 0);
  const half = hoverLook(player, null, 60)!, all = hoverLook(player, null, 500)!;
  expect(half.rim).toBeGreaterThan(0);
  expect(all.rim).toBeGreaterThan(half.rim);
  expect(all.rim).toBeLessThan(1);
  expect(all.bright!).toBeGreaterThan(half.bright!);
  expect(all.bright!).toBeGreaterThan(all.rim);
  expect(all).toMatchObject({ ...PLAIN, edge: all.edge, rim: all.rim });
  expect(hoverLook(other, null, 500)).toBeNull();
  hoverOver(null, 500);
  expect(hoverLook(player, null, 560)!.rim).toBeLessThan(all.rim);
  expect(hoverLook(player, null, 700)).toBeNull();
});

test("a body that buffs have given a look keeps it, and the color of its own edge", () => {
  const player = {}, look = { ...PLAIN, color: [90, 0, 120] as const, tint: 0.5, edge: [160, 60, 255] as const, rim: 0.7 };
  hoverOver(player, 0);
  const lit = hoverLook(player, look, 500)!;
  expect(lit).toMatchObject({ ...look, rim: lit.rim });
  expect(lit.rim).toBeGreaterThan(look.rim);
  expect(lit.bright!).toBeGreaterThan(0);
  expect(look.rim).toBe(0.7);
  hoverOver(null, 500);
  expect(hoverLook(player, look, 900)).toBe(look);
});

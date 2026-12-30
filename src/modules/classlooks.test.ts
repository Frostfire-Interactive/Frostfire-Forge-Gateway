import { expect, test } from "bun:test";
import { hidesLook, lookParticles, showingLooks } from "../webserver/public/js/core/classlooks.ts";
import { facingOf, spotFor } from "../webserver/public/js/core/facing.ts";

const halo = { name: "halo" };
const wearer = (id: number, x: number, over: any = {}) => ({ id, renderPosition: { x, y: 0 }, activeEffects: [{ kind: "look", particles: [halo] }], ...over });

test("only looks give look particles, the same list as long as the effects are the same", () => {
  const effects = [{ kind: "look", particles: [halo] }, { kind: "dot", particles: [{ name: "smoke" }] }, { kind: "look" }];
  expect(lookParticles(effects)).toEqual([halo]);
  expect(lookParticles(effects)).toBe(lookParticles(effects));
  expect(lookParticles(undefined)).toEqual([]);
});

test("nobody hidden, dead or a ghost shows a look", () => {
  for (const state of ["isVanished", "isStealth", "isDead", "isGhost"]) expect(hidesLook({ [state]: true })).toBe(true);
  expect(hidesLook({ isVanished: false })).toBe(false);
  const me = wearer(1, 0, { isGhost: true });
  expect([...showingLooks([me, wearer(2, 5, { isVanished: true }), wearer(3, 9)])]).toEqual(["3"]);
});

test("everyone in view who wears one shows it, however many they are", () => {
  const crowd = Array.from({ length: 200 }, (_, i) => wearer(i + 1, i));
  expect(showingLooks([...crowd, { id: 999, activeEffects: [] }]).size).toBe(200);
});

test("the way a character faces is the end of its animation's name, a diagonal the side it leans to", () => {
  expect(["walk_up", "idle_down", "cast_left", "mount_walk_right", "walk_upleft", "walk_downright"].map((name) => facingOf(name)))
    .toEqual(["up", "down", "left", "right", "left", "right"]);
  expect([facingOf("fall", "left"), facingOf(undefined)]).toEqual(["left", "down"]);
});

test("a particle sits where it is put for that way, is left out for null, and keeps its usual place for the rest", () => {
  const eyes = { localposition: { x: 1, y: 2 }, directions: { left: { x: -3, y: -8 }, up: null } };
  expect([spotFor(eyes, "left"), spotFor(eyes, "up"), spotFor(eyes, "down")]).toEqual([{ x: -3, y: -8 }, null, { x: 1, y: 2 }]);
  expect(spotFor(eyes, undefined)).toBeUndefined();
  expect(spotFor({ localposition: { x: 1, y: 2 } }, "left")).toBeUndefined();
});

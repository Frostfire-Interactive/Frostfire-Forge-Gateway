import { expect, test } from "bun:test";
import { hidesLook, lookParticles, setClassLooksMax, showingLooks } from "../webserver/public/js/core/classlooks.ts";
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
  expect([...showingLooks([me, wearer(2, 5, { isVanished: true }), wearer(3, 9)], me, 0)]).toEqual(["3"]);
});

test("the nearest others show theirs, and the player always", () => {
  const me = wearer(1, 0);
  const all = [wearer(2, 90), wearer(3, 10), me, wearer(4, -20), wearer(5, 300), { id: 6, renderPosition: { x: 1, y: 0 }, activeEffects: [] }];
  expect([...showingLooks(all, me, 10_000, 2)].sort()).toEqual(["1", "3", "4"]);
  expect([...showingLooks(all, me, 20_000, 0)]).toEqual(["1"]);
  expect(showingLooks(all, me, 30_000, 4).size).toBe(5);
});

test("the choice of the nearest stands for a moment", () => {
  const me = wearer(1, 0), a = wearer(2, 10), b = wearer(3, 20);
  expect(showingLooks([me, a, b], me, 50_000, 1).has("2")).toBe(true);
  a.renderPosition.x = 100;
  expect(showingLooks([me, a, b], me, 50_100, 1).has("2")).toBe(true);
  expect(showingLooks([me, a, b], me, 50_600, 1).has("3")).toBe(true);
});

test("a server that does not say keeps the usual limit", () => {
  const me = wearer(0, 0);
  const crowd = Array.from({ length: 30 }, (_, i) => wearer(i + 1, i + 1));
  setClassLooksMax(undefined);
  setClassLooksMax(null);
  expect(showingLooks(crowd, me, 90_000).size).toBe(21);
  setClassLooksMax(3);
  expect(showingLooks(crowd, me, 95_000).size).toBe(4);
  setClassLooksMax(20);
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

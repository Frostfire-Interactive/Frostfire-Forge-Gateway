import { expect, test } from "bun:test";
import { CUT_SHAPES, CUT_WAYS, cutPixels, cutSide, isCut, smolders, type CutLook } from "../webserver/public/js/core/particlecut";
import { fliesFree, movesOf, seenAt, setOff, slow, stretchOf, turnOf, type Moving } from "../webserver/public/js/core/particlemotion";
import { shapeOf } from "../webserver/public/js/core/particleshape";

const look = (over: Partial<CutLook>): CutLook => ({ shape: "orb", core: 0.6, glow: 0, reach: 0, brightness: 1, ...over });
const SIDE = 48, MARGIN = 0.1;
/** How many of its pixels are solid, half seen and open. */
function kinds(px: Uint8ClampedArray): { solid: number; soft: number } {
  let solid = 0, soft = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i]! > 230) solid++; else if (px[i]! > 12) soft++;
  return { solid, soft };
}

test("each shape is known by its name", () => {
  expect(CUT_SHAPES.map(shapeOf)).toEqual([...CUT_SHAPES]);
  expect(["round", "star", "ring", undefined].some(isCut)).toBe(false);
});

test("a shape has something solid to it, is another in each way it is cut, and is eaten away by the end", () => {
  for (const shape of CUT_SHAPES) {
    const whole = Array.from({ length: CUT_WAYS }, (_, way) => cutPixels(look({ shape }), [255, 140, 40], way, SIDE, MARGIN, 0));
    const at = kinds(whole[0]!), late = kinds(cutPixels(look({ shape }), [255, 140, 40], 0, SIDE, MARGIN, 1));
    expect([shape, at.solid + at.soft > 20]).toEqual([shape, true]);
    // (what is a solid thing keeps its form)
    expect([shape, late.solid + late.soft < at.solid + at.soft]).toEqual([shape, !["drop", "leaf", "chip"].includes(shape)]);
    // (a spark and a drop are the same streak each time: their size and way tell them apart; a patch that smolders is round)
    if (!["spark", "drop", "smolder"].includes(shape)) expect([shape, Buffer.compare(Buffer.from(whole[0]!), Buffer.from(whole[1]!)) === 0]).toEqual([shape, false]);
  }
});

test("an orb's edge is hard: most of it is solid", () => {
  const { solid, soft } = kinds(cutPixels(look({}), [90, 160, 255], 0, SIDE, MARGIN, 0));
  expect(solid).toBeGreaterThan(soft);
});

test("its middle goes from orange to yellow only as far as it is told to be hot", () => {
  const middle = (core: number) => { const px = cutPixels(look({ core }), [255, 80, 10], 0, SIDE, MARGIN, 0), at = (SIDE / 2 * SIDE + SIDE / 2) * 4; return px[at + 1]!; };
  expect(middle(1)).toBeGreaterThan(200);
  expect(middle(0)).toBeLessThan(100);
});

test("a patch that smolders is round and soft at its edge, and ground is told by it", () => {
  const at = (px: Uint8ClampedArray, x: number, y: number) => px[(y * SIDE + x) * 4 + 3]!, px = cutPixels(look({ shape: "smolder", core: 0, glow: 0 }), [255, 138, 28], 0, SIDE, 0, 0), half = SIDE / 2;
  expect(at(px, half, half)).toBeGreaterThan(240);
  expect(at(px, 0, 0)).toBe(0);
  const edge = Array.from({ length: half }, (_, x) => at(px, x, half)).filter((a) => a > 10 && a < 240);
  expect(edge.length).toBeGreaterThan(2);
  expect([smolders({ shape: "smolder" }), smolders({ shape: "flame" }), smolders({})]).toEqual([true, false, false]);
});

test("the pictures of the largest particle fit one page of the card", () => {
  for (const shape of CUT_SHAPES) for (const size of [3, 30, 512]) expect(cutSide(shape, size, 2)).toBeLessThanOrEqual(64);
});

const out = (): Moving => ({ velocity: { x: 9, y: 9 }, way: 9, big: 9, turn: 9, spin: 9, speed: 9, held: 9 });

test("one that is used again keeps nothing of what it was", () => {
  const p = out();
  setOff({ velocity: { x: 3, y: -4 } }, p, { x: 5, y: 5 }, null, () => 0.5);
  expect(p).toEqual({ velocity: { x: 3, y: -4 }, way: 1, big: 1, turn: Math.PI, spin: 0, speed: 5, held: null });
});

test("a burst sends each away from the middle, and the air slows it", () => {
  const particle = { velocity: { x: 0, y: 0 }, burst: 100, drag: 2 }, p = out();
  setOff(particle, p, { x: 10, y: 0 }, null, () => 0.5);
  expect(p.velocity.x).toBeCloseTo(67.5);
  expect(p.velocity.y).toBeCloseTo(0);
  for (let i = 0; i < 60; i++) slow(particle, p, 1 / 60);
  expect(p.velocity.x).toBeCloseTo(67.5 * Math.exp(-2));
  expect([particle, { velocity: { x: 5, y: 0 } }, { drag: 1 }].map(fliesFree)).toEqual([true, false, true]);
});

test("none is larger than the size it is given", () => {
  const p = out();
  for (let i = 0; i < 200; i++) { setOff({ vary: 0.6 }, p, { x: 0, y: 0 }); expect(p.big!).toBeLessThanOrEqual(1); expect(p.big!).toBeGreaterThanOrEqual(0.4); }
});

test("what points lies along its way, what does not tumbles, and a dot lies still", () => {
  const p = { ...out(), velocity: { x: 0, y: 20 }, held: null, turn: 1, spin: 2, lifetime: 1000, currentLife: 500 };
  expect(turnOf({ shape: "spark" }, p)).toBeCloseTo(Math.PI / 2);
  expect(turnOf({ shape: "chip" }, p)).toBeCloseTo(2);
  expect(turnOf({ shape: "round" }, p)).toBe(0);
  // with no way of its own it points up; in a flight a flame streams back and a spark flies on
  expect(turnOf({ shape: "flame" }, { ...p, velocity: { x: 0, y: 0 } })).toBeCloseTo(-Math.PI / 2);
  expect(turnOf({ shape: "flame" }, { ...p, held: 1 })).toBeCloseTo(1);
  expect(turnOf({ shape: "spark" }, { ...p, held: 1 })).toBeCloseTo(1 + Math.PI);
});

test("a streak shortens as it slows", () => {
  const p = { ...out(), held: null, speed: 100, velocity: { x: 100, y: 0 } };
  expect(stretchOf({ shape: "spark" }, p)).toBeCloseTo(1);
  expect(stretchOf({ shape: "spark" }, { ...p, velocity: { x: 0, y: 0 } })).toBeCloseTo(0.4);
  expect(stretchOf({ shape: "drop" }, { ...p, velocity: { x: 0, y: 0 } })).toBe(1);
});

test("a shape stays solid until the last of its life; a dot fades from sixty percent of it", () => {
  const p = { lifetime: 1000, currentLife: 200 };
  expect(seenAt({ shape: "spark", fade_in: 0 }, p)).toBe(1);
  expect(seenAt({ shape: "round", fade_in: 0 }, p)).toBeCloseTo(0.5);
});

test("a particle saved before any of this has none of it", () => {
  const none = { burst: 0, drag: 0, spin: 0, vary: 0, core: 0.5, aim: 0, orbit: 0, weave: 0, delay: 0 };
  expect(movesOf({})).toEqual(none);
  expect(movesOf({ burst: "12", drag: -3, vary: 4, core: 0 })).toEqual({ ...none, burst: 12, vary: 1, core: 0 });
  expect(movesOf({ burst: -90, aim: 3, orbit: "-45", weave: -2, delay: 80 })).toEqual({ ...none, burst: -90, aim: 1, orbit: -45, delay: 80 });
});

test("what is drawn in flies toward the middle, and what is aimed follows the way of the spell", () => {
  const p = out(), start = { x: 10, y: 0 };
  setOff({ burst: -100 }, p, start, null, () => 0.5);
  expect(p.velocity.x).toBeCloseTo(-92.5);
  // (a spell that flew down: all that is aimed leaves within the cone, whichever side it starts on)
  for (let i = 0; i < 200; i++) {
    const at = Math.random() * Math.PI * 2;
    setOff({ burst: 100, aim: 1 }, p, { x: Math.cos(at) * 10, y: Math.sin(at) * 10 }, null, Math.random, Math.PI / 2);
    expect(Math.abs(Math.atan2(p.velocity.x, p.velocity.y))).toBeLessThanOrEqual(0.88);
  }
  setOff({ burst: 100, aim: 1 }, p, start, null, () => 0.5);
  expect(p.velocity.x).toBeGreaterThan(0);
  expect(p.velocity.y).toBeCloseTo(0);
});

test("a cross of light and a ring of sound stand as they are", () => {
  const p = { ...out(), velocity: { x: 9, y: 9 }, held: null, turn: 1, spin: 2, lifetime: 1000, currentLife: 500 };
  expect(["ray", "toll"].map((shape) => turnOf({ shape }, p))).toEqual([0, 0]);
  expect(turnOf({ shape: "rune" }, p)).toBeCloseTo(2);
});

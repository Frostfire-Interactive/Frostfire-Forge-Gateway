import { expect, test } from "bun:test";
import { covers, within, type Area } from "../webserver/public/js/core/bossareas";
import { clearGroundEffects, effectsOn, effectsOverGround, latest, noteWay } from "../webserver/public/js/core/effectparticles";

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

test("the head of a bolt is left out of the ground its spell comes down on, unless it is all there is", () => {
  const at = { x: 0, y: 0, covers: 1, place: () => ({ x: 0, y: 0 }) }, head = { name: "head", static_light: true, amount: 1, interval: 1, lifetime: 500 }, sparks = { name: "sparks", amount: 4, interval: 1, lifetime: 500 };
  const names = (key: string, particles: any[]) => {
    effectsOverGround([{ key, ...at, particles }]);
    return effectsOverGround([{ key, ...at, particles }]).flatMap((s) => s.particles.map((p) => p.name));
  };
  clearGroundEffects();
  names("a", [head, sparks]);
  expect(names("a", [head, sparks])).toEqual(["sparks"]);
  clearGroundEffects();
  names("b", [head]);
  expect(names("b", [head])).toEqual(["head"]);
  clearGroundEffects();
});

/** Shown from no side, so that nothing needs a page to be drawn on. */
const unseen = { directions: { down: null }, localposition: { x: 0, y: 0 }, velocity: { x: 0, y: 0 }, lifetime: 400, interval: 60 };
/** What is out of each particle after `ms` more, with `hits` told all the while. */
function goOn(host: any, particles: any[], ms: number, hits: Map<string, number> | null = null): Record<string, any[]> {
  for (let at = 0; at < ms; at += 10) {
    const source = effectsOn(host, 0, 0, particles, hits);
    if (!source) return {};
    source.facing = "down";
    for (const p of source.particles) source.updateParticle(p, source as any, {} as any, 0.01);
  }
  return host.effectSource?.particleArrays ?? {};
}

test("a burst leaves at once, and whole again with each new hit", () => {
  const host = {}, splinters = { ...unseen, name: "splinters", burst: 50, amount: 6 }, hit = (id: number) => new Map([["splinters", id]]);
  expect(goOn(host, [splinters], 10, hit(1)).splinters).toHaveLength(6);
  expect(goOn(host, [splinters], 100, hit(1)).splinters).toHaveLength(6);
  expect(goOn(host, [splinters], 10, hit(2)).splinters).toHaveLength(12);
  // (never more than two hits are out, however fast they come)
  expect(goOn(host, [splinters], 10, hit(3)).splinters).toHaveLength(12);
  // one that comes while the last fades is seen as well
  goOn(host, [], 350);
  expect(goOn(host, [splinters], 10, hit(4)).splinters!.length).toBeGreaterThanOrEqual(6);
});

test("two casters of one kind of spell each show their hits, and none that nobody made", () => {
  const host = {}, splinters = { ...unseen, name: "splinters", burst: 50, amount: 6, lifetime: 60 };
  const both = (...ids: number[]) => { const hits = new Map<string, number>(); for (const id of ids) latest(hits, "splinters", id); return hits; };
  goOn(host, [splinters], 10, both(1));
  expect(goOn(host, [splinters], 100, both(1, 2)).splinters).toHaveLength(0);
  // (the first strikes again while the other's is still told of, in either order; then only the older is left)
  expect(goOn(host, [splinters], 10, both(3, 2)).splinters).toHaveLength(6);
  expect(goOn(host, [splinters], 100, both(2)).splinters).toHaveLength(0);
});

test("what waits is given off once its time has come, and not when the effect is over by then", () => {
  const late = { ...unseen, name: "late", burst: 50, amount: 3, delay: 100 }, host = {}, short = {};
  expect(goOn(host, [late], 80).late).toHaveLength(0);
  expect(goOn(host, [late], 40).late).toHaveLength(3);
  goOn(short, [late], 50);
  expect(goOn(short, [], 100)).toEqual({});
});

test("what circles stays on its ring", () => {
  const host = {}, moon = { ...unseen, name: "moon", amount: 1, interval: 1, lifetime: 9000, ring: true, spread: { x: 40, y: 20 }, orbit: 90 };
  const [p] = goOn(host, [moon], 30).moon!, from = p.angle;
  goOn(host, [moon], 1000);
  expect(p.angle - from).toBeCloseTo(Math.PI / 2);
  expect((p.localposition.x / 20) ** 2 + (p.localposition.y / 10) ** 2).toBeCloseTo(1);
});

test("a hit knows the way of the spell that brought it, for a moment", () => {
  const host: any = {};
  noteWay(host, 1.5);
  expect(effectsOn(host, 0, 0, [{ ...unseen, name: "a" }])!.toward).toBe(1.5);
  noteWay(host, 1.5, performance.now() - 2000);
  expect(effectsOn(host, 0, 0, [{ ...unseen, name: "a" }])!.toward).toBeNull();
});

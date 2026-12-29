import { afterAll, beforeAll, expect, test } from "bun:test";
import { drawSmoke, wispAt, wispsOf } from "../webserver/public/js/core/bodysmoke.ts";
import { drawAgain, effectSource, reachOf, wornOn } from "../webserver/public/js/core/effectparticles.ts";
import { glowsOf, setGlowing, takeGlows } from "../webserver/public/js/core/glowqueue.ts";
import { heightOn } from "../webserver/public/js/core/playersize.ts";
import { updateSourceParticle } from "../webserver/public/js/core/sourceparticles.ts";

// A reflection shows what is on a character too. It is a second picture in the same frame: it must not move anything on.

/** A canvas's context that notes where pictures are drawn. */
function pen(): any {
  const drawn: number[][] = [], known: any = { canvas: { width: 64, height: 64 }, drawn, drawSquare: undefined, globalAlpha: 1, getTransform: () => ({}), drawImage: (_: unknown, ...at: number[]) => drawn.push(at) };
  return new Proxy(known, {
    get: (to, name) => (name in to ? to[name] : name === "createImageData" ? (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) })),
    set: (to, name, value) => ((to[name] = value), true),
  });
}
const had = (globalThis as any).document;
beforeAll(() => { (globalThis as any).document = { createElement: () => ({ width: 0, height: 0, getContext: pen }) }; });
afterAll(() => { (globalThis as any).document = had; });

const spark = (more: object = {}): any => ({ name: "spark", size: 4, amount: 5, interval: 1, lifetime: 1000, opacity: 1, color: "#ff8800", velocity: { x: 0, y: -20 }, localposition: { x: 0, y: -30 }, ...more });
function sourceOf(particle: any): any {
  const source = effectSource();
  source.position = { x: 100, y: 200 };
  source.particles = [particle];
  source.live = new Set([particle.name]);
  for (let i = 0; i < 10; i++) updateSourceParticle(particle, source, pen(), 0.016);
  return source;
}

test("the particles on a character are drawn once more where they are, and stay as they were", () => {
  const source = sourceOf(spark()), before = JSON.stringify(source.particleArrays), on = pen();
  expect(source.particleArrays.spark.length).toBe(5);
  drawAgain(source, on, true, false);
  expect(on.drawn.length).toBe(5);
  expect(JSON.stringify(source.particleArrays)).toBe(before);
});

test("those under a character are drawn before it, the others after it", () => {
  for (const [zIndex, over] of [[1, false], [3, true], [undefined, true]] as const) {
    const source = sourceOf(spark({ zIndex })), before = pen(), after = pen();
    drawAgain(source, before, false, false);
    drawAgain(source, after, true, false);
    expect([before.drawn.length, after.drawn.length]).toEqual(over ? [0, 5] : [5, 0]);
  }
});

test("mirrored up into the water, they are those of the other side", () => {
  // (wings: seen from behind only)
  const source = wornOn(sourceOf(spark({ directions: { down: null } })), { layeredAnimation: { currentAnimationName: "idle_down" } });
  const same = pen(), turned = pen();
  drawAgain(source, same, true, false);
  drawAgain(source, turned, true, true);
  expect([same.drawn.length, turned.drawn.length]).toEqual([0, 5]);
});

test("room is made for all of them, to a point", () => {
  const source = sourceOf(spark()), { across, up, down } = reachOf(source, 100, 200, 72);
  for (const p of source.particleArrays.spark) {
    expect(up).toBeGreaterThanOrEqual(-p.localposition.y);
    expect(across).toBeGreaterThanOrEqual(Math.abs(p.localposition.x));
  }
  expect(down).toBeLessThan(10);
  expect(reachOf(sourceOf(spark({ localposition: { x: 0, y: -500 } })), 100, 200, 72).up).toBe(72);
});

test("the smoke is drawn once more as it is", () => {
  const host = {}, colors = { dark: [0, 0, 0], light: [1, 1, 1], light2: [2, 2, 2] } as const;
  const wisps = [...wispsOf(host, 0, 0, 1000)], places = wisps.map((w) => wispAt(w, 1000)), on = pen();
  // (told another place, as the turned picture of a character may be: it is not taken for a step)
  drawSmoke(on, host, colors, 1016, 9, 5, 1, false, true);
  expect(on.drawn.length).toBeGreaterThan(10);
  expect(wispsOf(host, 0, 0, 1000).map((w) => wispAt(w, 1000))).toEqual(places);
  drawSmoke(on, {}, colors, 1016, 0, 0, 1, false, true);
});

test("what shines of a reflection is not queued for the light as it is: it is cut to the water first", () => {
  setGlowing(true);
  const source = sourceOf(spark({ glow_intensity: 1 }));
  takeGlows();
  drawAgain(source, pen(), true, false);
  expect(glowsOf(() => drawAgain(source, pen(), true, false)).length).toBe(5);
  expect(takeGlows().length).toBe(5);
});

test("a large character is mirrored about its soles, which stay where they are", () => {
  const player = { bodySize: 2 };
  expect(heightOn(player, 100, 119)).toBe(119);
  expect(heightOn(player, 100, 78)).toBe(37);
  expect(heightOn({}, 100, 78)).toBe(78);
});

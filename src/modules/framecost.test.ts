import { afterEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { afterFrame, frameDrawn } from "../webserver/public/js/core/drawnframe.ts";
import { queueGlow, queueSprite, restGlows, setGlowing, takeGlows } from "../webserver/public/js/core/glowqueue.ts";
import { forgetSettings, skipUnchanged } from "../webserver/public/js/core/glmap/unchanged.ts";
import { lightDue } from "../webserver/public/js/core/lightrate.ts";
import { clearLayer } from "../webserver/public/js/core/layerclear.ts";
import { nearSpriteView, restUnlessNear, restedStep } from "../webserver/public/js/core/particlerest.ts";
import { inSpriteView, setSpriteView, withoutSpriteView } from "../webserver/public/js/core/spriteview.ts";

// What a frame leaves out: particles beside the screen, layers with nothing on them, and frames the game does not draw.

afterEach(() => setSpriteView(null));

test("a particle is seen when any of it is on the screen, wherever the camera is and at any zoom", () => {
  // the world point (1000, 500) in the top left corner, twice as large: 400 by 300 of the world is seen
  setSpriteView({ a: 2, d: 2, e: -2000, f: -1000 }, 800, 600);
  expect(inSpriteView(1200, 650, 1)).toBe(true);
  expect(inSpriteView(996, 650, 5)).toBe(true);
  expect(inSpriteView(994, 650, 5)).toBe(false);
  expect(inSpriteView(1404, 650, 5)).toBe(true);
  expect(inSpriteView(1406, 650, 5)).toBe(false);
  expect(inSpriteView(1200, 494, 5)).toBe(false);
  expect(inSpriteView(1200, 806, 5)).toBe(false);
});

test("with no world being drawn, or a body drawn at another size, everything is seen", () => {
  expect(inSpriteView(-9999, 0, 1)).toBe(true);
  setSpriteView({ a: 1, d: 1, e: 0, f: 0 }, 100, 100);
  withoutSpriteView(() => expect(inSpriteView(-9999, 0, 1)).toBe(true));
  expect(inSpriteView(-9999, 0, 1)).toBe(false);
});

test("only what is on the screen glows", () => {
  const sprite = { canvas: {} as any, x: 0, y: 0, size: 10, half: 5, shared: true, fine: 1 };
  setGlowing(true);
  takeGlows();
  setSpriteView({ a: 1, d: 1, e: 0, f: 0 }, 100, 100);
  queueSprite({} as any, sprite, 50, 50, 1);
  queueSprite({} as any, sprite, 150, 50, 1);
  expect(takeGlows().map((g) => g.x)).toEqual([45]);
});

function layer() {
  const did: string[] = [];
  const ctx: any = { canvas: { width: 8, height: 8, style: { visibility: "" } } };
  for (const name of ["fill", "stroke", "fillRect", "strokeRect", "fillText", "strokeText", "drawImage", "putImageData", "clearRect", "save", "restore", "setTransform"]) ctx[name] = () => void did.push(name);
  const cleared = () => { did.length = 0; clearLayer(ctx); return did.includes("clearRect"); };
  return { ctx, cleared };
}

test("a layer is cleared after something was drawn on it, and not again", () => {
  const { ctx, cleared } = layer();
  expect(cleared()).toBe(true);
  expect(cleared()).toBe(false);
  ctx.fillText("x", 0, 0);
  expect(cleared()).toBe(true);
  expect(cleared()).toBe(false);
});

test("a layer that stays empty leaves the page, and is back with the first thing drawn on it", () => {
  const { ctx, cleared } = layer();
  for (let i = 0; i < 100; i++) cleared();
  expect(ctx.canvas.style.visibility).toBe("hidden");
  ctx.stroke();
  expect(ctx.canvas.style.visibility).toBe("");
  expect(cleared()).toBe(true);
  expect(ctx.canvas.style.visibility).toBe("");
});

test("what is drawn along with the game's frames is drawn once for each", () => {
  const at: number[] = [];
  afterFrame((now) => at.push(now));
  frameDrawn(5);
  frameDrawn(9);
  expect(at).toEqual([5, 9]);
  const core = (file: string) => readFileSync(new URL(`../webserver/public/js/core/${file}`, import.meta.url), "utf8");
  expect(core("minimap.ts")).not.toContain("requestAnimationFrame(");
});

test("the map draws the parts of the world that reach the canvas, and no others", async () => {
  const { reachesTarget } = await import("../webserver/public/js/core/glmap/onscreen.ts");
  const canvas = { scaleX: 2, scaleY: 2, translateX: -2000, translateY: -1000, width: 800, height: 600 };
  expect(reachesTarget(canvas, 1000, 500, 100, 100)).toBe(true);
  expect(reachesTarget(canvas, 0, 500, 990, 100)).toBe(true);
  expect(reachesTarget(canvas, 0, 500, 960, 100)).toBe(false);
  expect(reachesTarget(canvas, 1440, 500, 100, 100)).toBe(false);
  expect(reachesTarget(canvas, 1000, 840, 100, 100)).toBe(false);
});

test("particles beside the screen are moved on once in four frames, by all the time since", () => {
  const rest = { frames: 0, owed: 0 };
  const steps = (near: boolean, frames: number) => Array.from({ length: frames }, () => { const step = restedStep(rest, 1); if (step !== null) restUnlessNear(rest, near); return step; });
  expect(steps(false, 9)).toEqual([1, null, null, null, 4, null, null, null, 4]);
  expect(steps(true, 6)).toEqual([null, null, null, 4, 1, 1]);
  setSpriteView({ a: 1, d: 1, e: 0, f: 0 }, 100, 100);
  expect(nearSpriteView(160, 50, 5)).toBe(true);
  expect(nearSpriteView(180, 50, 5)).toBe(false);
});

test("the light is drawn on every frame at 60 and 72 Hz, and about 72 times a second on faster screens while the view stands still", () => {
  let now = 0;
  const drawn = (hz: number) => { for (let i = 0; i < 300; i++) lightDue(now += 1000 / hz, { a: 1, e: 0, f: 0 }, 100, 100); let n = 0; for (let i = 0; i < hz * 2; i++) if (lightDue(now += 1000 / hz, { a: 1, e: 0, f: 0 }, 100, 100)) n++; return Math.round(n / 2); };
  expect([60, 72, 90, 144, 240].map(drawn)).toEqual([60, 72, 90, 72, 80]);
});

test("nothing is queued for the light while it rests", () => {
  setGlowing(true);
  takeGlows();
  restGlows(true);
  queueGlow({} as any, {} as any, 0, 0, 1, 1, 1);
  restGlows(false);
  expect(takeGlows()).toEqual([]);
});

test("the light is drawn whenever the view moves, zooms or changes size", () => {
  let now = 1e6;
  const at = (e: number, a = 1, width = 100) => lightDue(now += 1000 / 144, { a, e, f: 0 }, width, 100);
  for (let i = 0; i < 300; i++) at(0);
  const still = [at(0), at(0), at(0), at(0)];
  expect(still.filter(Boolean).length).toBe(2);
  expect([at(1), at(2), at(3), at(3, 2), at(3, 2, 200)]).toEqual([true, true, true, true, true]);
});

test("WebGL is told only what changes, and everything again once its context is new", () => {
  const did: string[] = [];
  const gl: any = { TEXTURE0: 100 };
  for (const name of ["uniform1i", "uniform1f", "uniform2i", "uniform2f", "uniform4f", "uniform1iv", "uniform1fv", "uniform4fv", "activeTexture", "bindTexture", "deleteTexture", "useProgram", "bindVertexArray"]) gl[name] = () => did.push(name);
  const count = (run: () => void) => { did.length = 0; run(); return did.length; };
  skipUnchanged(gl);
  const at = {}, other = {}, list = new Int32Array([1, 2]), texture = {}, program = {};
  expect(count(() => { gl.uniform2f(at, 1, 2); gl.uniform2f(at, 1, 2); gl.uniform2f(other, 1, 2); gl.uniform2f(at, 1, 3); gl.uniform1i(null, 1); })).toBe(3);
  expect(count(() => { gl.uniform1iv(list, list); gl.uniform1iv(list, list); list[0] = 5; gl.uniform1iv(list, list); })).toBe(2);
  // (a texture is bound to the unit in use)
  expect(count(() => { gl.bindTexture(1, texture); gl.bindTexture(1, texture); gl.activeTexture(100); gl.activeTexture(101); gl.bindTexture(1, texture); })).toBe(3);
  expect(count(() => { gl.deleteTexture(texture); gl.bindTexture(1, texture); })).toBe(2);
  expect(count(() => { gl.useProgram(program); gl.useProgram(program); forgetSettings(gl); gl.useProgram(program); gl.bindTexture(1, texture); })).toBe(3);
});

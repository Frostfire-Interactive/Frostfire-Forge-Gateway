import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const core = join(import.meta.dir, "../webserver/public/js/core");
const read = (file: string) => readFileSync(join(core, file), "utf8");
const gameCanvas = read("gamecanvas.ts");
const ui = read("ui.ts");
const renderer = read("renderer.ts");
const map = read("map.ts");
const mobileMap = read("glmap-mobile/index.ts");

describe("the game canvas lets the mobile map show through", () => {
  test("the mobile renderer draws the map on its own canvases under the game canvas", () => {
    // (so the game canvas has to be see-through there: what it clears to is what covers the map)
    expect(mobileMap).toContain("anchor.parentNode?.insertBefore(c, anchor);");
  });

  test("it has an alpha channel on the mobile renderer and none on the desktop one, and is filled black only on the desktop one", () => {
    // An opaque canvas clears to black: on mobile that hid the whole ground under the characters.
    expect(gameCanvas).toContain('canvas.getContext("2d", { alpha: MOBILE_RENDERER })');
    expect(gameCanvas).toContain("if (!MOBILE_RENDERER) {");
  });

  test("the game opens and clears it through gamecanvas.ts, the code the map render test runs", () => {
    expect(ui).toContain("const ctx = openGameContext(canvas);");
    expect(ui).not.toContain('canvas.getContext("2d"');
    expect(renderer).toContain("clearGameCanvas(ctx);");
    const frame = renderer.slice(renderer.indexOf("clearGameCanvas(ctx);") - 400, renderer.indexOf("clearGameCanvas(ctx);"));
    expect(frame).not.toContain('ctx.fillStyle = "#000000";');
  });

  test("the layer cuts come from layercuts.ts, which the map render test can load on its own", () => {
    expect(map).toContain('from "./layercuts.js";');
    expect(map).not.toContain("export function computeLayerCuts");
  });

  test("only ui.ts opens the game canvas, so its options are the ones that count", () => {
    // (the first getContext call on a canvas fixes its options: another, earlier one would undo this)
    expect(ui).toContain('const canvas = document.getElementById("game") as HTMLCanvasElement;');
  });
});

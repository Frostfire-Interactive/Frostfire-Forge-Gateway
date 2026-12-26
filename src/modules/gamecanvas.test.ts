import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const core = join(import.meta.dir, "../webserver/public/js/core");
const read = (file: string) => readFileSync(join(core, file), "utf8");
const ui = read("ui.ts");
const renderer = read("renderer.ts");
const map = read("map.ts");

describe("the game canvas", () => {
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

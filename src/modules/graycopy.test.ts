import { expect, test } from "bun:test";
import { Glob } from "bun";
import { grayCopy } from "../webserver/public/js/core/graycopy";

test("a gray copy is painted without the canvas' filter, which Safari does not have", () => {
  const steps: string[] = [];
  const context = {
    globalCompositeOperation: "source-over", fillStyle: "",
    set filter(_to: string) { steps.push("filter"); },
    drawImage(_picture: unknown, ...at: number[]) { steps.push(`${this.globalCompositeOperation} picture ${at}`); },
    fillRect(...at: number[]) { steps.push(`${this.globalCompositeOperation} ${this.fillStyle} ${at}`); },
  };
  const before = (globalThis as any).document;
  (globalThis as any).document = { createElement: () => ({ getContext: () => context }) };
  try {
    const copy = grayCopy({} as HTMLImageElement, 32, 40)!;
    expect([copy.width, copy.height]).toEqual([32, 40]);
  } finally { (globalThis as any).document = before; }
  expect(steps).toEqual(["source-over picture 0,0,32,40", "saturation #000 0,0,32,40", "destination-in picture 0,0,32,40"]);
});

test("nothing in the game client grays a picture with the canvas' filter", async () => {
  const core = new URL("../webserver/public/js/core/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
  const found: string[] = [];
  for await (const file of new Glob("**/*.ts").scan(core)) {
    if (/\.filter\s*=\s*["'`]grayscale/.test(await Bun.file(`${core}/${file}`).text())) found.push(file);
  }
  expect(found).toEqual([]);
});

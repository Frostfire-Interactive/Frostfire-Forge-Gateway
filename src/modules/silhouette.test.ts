// The player's own figure over the roof, wall or tree that covers them.
import { afterAll, expect, test } from "bun:test";
import { drawSilhouette } from "../webserver/public/js/core/silhouette";

const before = (globalThis as any).document;
let made = 0;
const pen = () => ({ drawImage() {}, fillRect() {} });
(globalThis as any).document = { createElement: () => { made++; return { getContext: pen }; } };
afterAll(() => { (globalThis as any).document = before; });

const layer = (image: object) => ({ currentFrame: 0, frames: [{ imageElement: image, width: 64, height: 64, offset: { x: 0, y: -6 } }] });
const scene = () => {
  const drawn: Array<{ how: string; x: number; y: number }> = [];
  return { drawn, globalCompositeOperation: "source-over", drawImage(_: unknown, x: number, y: number) { drawn.push({ how: this.globalCompositeOperation, x, y }); } };
};

test("the figure lies only on what is there already, where the character stands, and is made once for each step", () => {
  const image = { complete: true, naturalWidth: 64 }, on = scene();
  drawSilhouette(on as any, [layer(image)], 100, 200);
  const first = made;
  drawSilhouette(on as any, [layer(image)], 101, 200);
  expect(made).toBe(first);
  expect(on.drawn).toEqual([{ how: "source-atop", x: 68, y: 162 }, { how: "source-atop", x: 69, y: 162 }]);
  expect(on.globalCompositeOperation).toBe("source-over");
});

test("nothing is drawn of a character whose pictures are not there yet", () => {
  const on = scene();
  drawSilhouette(on as any, [layer({ complete: false, naturalWidth: 0 })], 100, 200);
  expect(on.drawn).toEqual([]);
});

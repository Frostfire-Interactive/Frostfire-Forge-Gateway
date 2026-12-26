// The page of the test that soft edges look as a canvas' own filter makes them (src/modules/softpaint.test.ts). `__far(name)` is how
// far apart the two are where they differ most, of 255.
import { grayCopy } from "../../webserver/public/js/core/graycopy.js";
import { blurPixels, lightenPixels, paintSoft, softPicture } from "../../webserver/public/js/core/softpaint.js";

const W = 200, H = 140;
const sheet = () => Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", { willReadFrequently: true })!;
const pixels = (g: CanvasRenderingContext2D) => g.getImageData(0, 0, W, H).data;

/** How far apart two pictures are, each color as much as it shows. */
function apart(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let far = 0;
  for (let i = 0; i < a.length; i += 4) {
    far = Math.max(far, Math.abs(a[i + 3]! - b[i + 3]!));
    for (let c = i; c < i + 3; c++) far = Math.max(far, Math.abs(a[c]! * a[i + 3]! - b[c]! * b[i + 3]!) / 255);
  }
  return far;
}

/** A picture in many colors with see-through parts. */
function picture(): HTMLCanvasElement {
  const g = sheet();
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `hsla(${i * 47}, 80%, ${20 + (i % 5) * 15}%, ${0.4 + (i % 4) * 0.2})`;
    g.fillRect(20 + ((i * 31) % 140), 15 + ((i * 17) % 90), 8 + (i % 7) * 3, 8 + (i % 3) * 5);
  }
  return g.canvas;
}

type Draw = (g: CanvasRenderingContext2D) => void;
const shape: Draw = (g) => { g.beginPath(); g.moveTo(10, 5); g.lineTo(60, 20); g.lineTo(35, 55); g.closePath(); g.fill(); };
const line: Draw = (g) => { g.lineWidth = 6; g.beginPath(); g.moveTo(10, 10); g.lineTo(60, 40); g.lineTo(15, 50); g.stroke(); };
/** One color, painted by the filter and by a shadow, on a canvas made ready the same. */
function soft(blur: number, color: string, ready: Draw, draw: Draw): number {
  const [is, should] = [sheet(), sheet()];
  for (const g of [is, should]) ready(g);
  should.filter = `blur(${blur}px)`;
  should.fillStyle = should.strokeStyle = color;
  draw(should);
  paintSoft(is, blur, color, draw);
  return apart(pixels(is), pixels(should));
}
const bigger: Draw = (g) => { g.setTransform(2, 0, 0, 2, 20, 10); };
/** The filter's answer for a full-color picture. */
function filtered(filter: string): Uint8ClampedArray {
  const g = sheet();
  g.filter = filter;
  g.drawImage(picture(), 0, 0);
  return pixels(g);
}

const CASES: Record<string, () => number> = {
  "a shape": () => soft(4, "rgb(196, 90, 30)", bigger, shape),
  "a line, half see-through": () => soft(9, "rgba(14, 14, 20, 0.45)", (g) => { bigger(g); g.globalAlpha = 0.5; }, line),
  "within a clip": () => soft(6, "#1a1a10", (g) => { bigger(g); g.beginPath(); g.moveTo(10, 10); g.lineTo(60, 40); g.lineTo(15, 50); g.clip(); }, line),
  "without a blur": () => soft(0, "#000", bigger, (g) => g.fillRect(10, 10, 30, 20)),
  "a picture": () => {
    const px = sheet();
    px.drawImage(picture(), 0, 0);
    const d = pixels(px);
    blurPixels(d, W, H, 3);
    return apart(d, filtered("blur(3px)"));
  },
  "a picture, where there is no filter": () => {
    const g = new Proxy(sheet(), {
      has: (on, key) => key !== "filter" && key in on,
      get: (on, key) => { const it = (on as any)[key]; return typeof it === "function" ? it.bind(on) : it; },
    });
    return apart(softPicture(g, picture(), 0, 0, W, H, 1), filtered("blur(1px)"));
  },
  "a lighter picture": () => {
    const g = sheet();
    g.drawImage(picture(), 0, 0);
    const d = pixels(g);
    lightenPixels(d, 1.05, 1.25);
    return apart(d, filtered("saturate(1.05) brightness(1.25)"));
  },
  "a gray picture": () => {
    const d = pixels(grayCopy(picture(), W, H)!.getContext("2d")!);
    let color = 0;
    for (let i = 0; i < d.length; i += 4) color = Math.max(color, (Math.max(d[i]!, d[i + 1]!, d[i + 2]!) - Math.min(d[i]!, d[i + 1]!, d[i + 2]!)) * (d[i + 3]! / 255));
    return color;
  },
};
(window as any).__cases = Object.keys(CASES);
(window as any).__far = (name: string) => CASES[name]!();

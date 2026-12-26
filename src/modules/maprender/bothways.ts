// The page of the test that WebGPU draws what WebGL does (src/modules/bothways.test.ts). It draws a made-up part of a world, with
// all that the map's and the world's shaders can do, as the URL asks for it (?renderer=webgl or webgpu), and gives the pixels.
import { renderMapPass, setMap } from "../../webserver/public/js/core/glmap/index.js";
import { getGL } from "../../webserver/public/js/core/glmap/context.js";
import { clearGameCanvas, openGameContext, worldContext } from "../../webserver/public/js/core/gamecanvas.js";
import type { Look } from "../../webserver/public/js/core/glworld/passes.js";
import { computeLayerCuts } from "../../webserver/public/js/core/layercuts.js";
import { seedSnowCover, setTileSnow } from "../../webserver/public/js/core/snowcover.js";
import { setTileWaves } from "../../webserver/public/js/core/tilewaves.js";
import { smoothContext } from "../../webserver/public/js/core/smoothcanvas.js";

// (how WebGPU fails, when the test asks for that)
const FAILS: Record<string, (gpu: any) => any> = {
  none: () => undefined,
  "no card": (gpu) => ({ ...gpu, requestAdapter: async () => null }),
  silent: (gpu) => ({ ...gpu, requestAdapter: () => new Promise(() => {}) }),
  refuses: (gpu) => ({ ...gpu, requestAdapter: async () => { throw new Error("refused"); } }),
  "stays away": (gpu) => { let asked = 0; return { requestAdapter: () => (asked++ ? Promise.resolve(null) : gpu.requestAdapter()), getPreferredCanvasFormat: () => gpu.getPreferredCanvasFormat() }; },
};
if (new URLSearchParams(location.search).get("fails") === "both") {
  Object.defineProperty(navigator, "gpu", { value: undefined });
  const real = HTMLCanvasElement.prototype.getContext as any;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: unknown[]) { return kind === "webgl2" ? null : real.call(this, kind, ...more); } as any;
}
const fails = FAILS[new URLSearchParams(location.search).get("fails") ?? ""];
if (fails) Object.defineProperty(navigator, "gpu", { value: fails((navigator as any).gpu) });

const TILE = 16, CHUNK = 32, SHEET = 16, ROWS = 6, WIDTH = 1024, HEIGHT = 768;

/** Always the same chance. */
function chance(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What is drawn in each case. */
type Case = { zoom: number; at: [number, number]; shift: { x: number; y: number } | null; snow: number; wind: number; night: boolean; grey: "plain" | "ghostly" | null };
const CASES: Record<string, Case> = {
  day: { zoom: 1, at: [0, 0], shift: null, snow: 0, wind: 0, night: false, grey: null },
  "wind, between pixels": { zoom: 2, at: [150, 90], shift: { x: 0.35, y: 0.6 }, snow: 0, wind: 1, night: false, grey: null },
  "snow by night": { zoom: 1.5, at: [40, 60], shift: null, snow: 0.6, wind: 0.5, night: true, grey: null },
  "deep snow": { zoom: 3, at: [300, 200], shift: { x: -0.25, y: 0 }, snow: 1, wind: 0.3, night: false, grey: null },
  dead: { zoom: 1, at: [200, 100], shift: null, snow: 0, wind: 0.2, night: false, grey: "plain" },
  ghost: { zoom: 1, at: [200, 100], shift: null, snow: 0, wind: 0.2, night: true, grey: "ghostly" },
};

/** Rows of tiles: grass, stones, a path's edge (half of each), leaves, flowers with see-through parts, a trunk. */
function tileset(): HTMLCanvasElement {
  const canvas = document.createElement("canvas"), any = chance(1);
  canvas.width = SHEET * TILE;
  canvas.height = ROWS * TILE;
  const pen = canvas.getContext("2d")!, picture = pen.createImageData(canvas.width, canvas.height);
  const grass = [[70, 130, 50], [84, 146, 58], [60, 116, 46]], stone = [[140, 130, 120], [160, 150, 138], [120, 112, 104]], leaf = [[20, 50, 24], [44, 86, 40], [70, 130, 60], [104, 170, 84]];
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    const row = Math.floor(y / TILE), tx = x % TILE, ty = y % TILE, pick = (list: number[][]) => list[Math.floor(any() * list.length)]!;
    let color: number[] = pick(grass), alpha = 255;
    if (row === 1) color = pick(stone);
    else if (row === 2) color = tx < 8 + Math.round(2 * Math.sin(ty)) ? pick(grass) : pick(stone);
    else if (row === 3) { color = pick(leaf); if (Math.hypot(tx - 7.5, ty - 7.5) > 7 + any()) alpha = 0; }
    else if (row === 4) { color = any() < 0.4 ? pick(grass) : [220, 80, 120]; alpha = Math.hypot(tx - 7.5, ty - 7.5) > 4 ? 0 : any() < 0.2 ? 120 : 255; }
    else if (row === 5) { color = [90, 60, 40]; if (tx < 4 || tx > 11) alpha = 0; }
    picture.data.set([...color, alpha], (y * canvas.width + x) * 4);
  }
  pen.putImageData(picture, 0, 0);
  return canvas;
}

function chunkAt(cx: number, cy: number, any: () => number) {
  const make = (name: string, zIndex: number, tile: (x: number, y: number) => number) => ({ name, zIndex, data: Array.from({ length: CHUNK * CHUNK }, (_, i) => {
    const at = tile(i % CHUNK, Math.floor(i / CHUNK));
    // (turned and mirrored in each way there is)
    return at ? ((at | (any() < 0.4 ? Math.floor(any() * 8) << 29 : 0)) >>> 0) : 0;
  }) });
  const gid = (row: number) => row * SHEET + 1 + Math.floor(any() * SHEET);
  const path = (x: number) => Math.abs(x - 14 - cy * 3) < 3 ? 1 : Math.abs(x - 14 - cy * 3) === 3 ? 2 : 0;
  const tree = (x: number, y: number) => x % 7 === 3 && y % 8 >= 3 && y % 8 <= 6;
  return {
    width: CHUNK, height: CHUNK, chunkX: cx, chunkY: cy,
    layers: [
      make("Ground", 0, (x) => gid(path(x))),
      make("Flowers", 1, () => (any() < 0.12 ? gid(4) : 0)),
      make("Tree Shadow", 3, (x, y) => (tree(x, y) || tree(x - 1, y) ? gid(3) : 0)),
      make("Trees", 4, (x, y) => (tree(x, y) ? gid(y % 8 === 6 ? 5 : 3) : 0)),
      make("Treetops", 6, (x, y) => (any() < 0.15 && x % 7 > 3 && y > 8 ? gid(3) : 0)),
    ],
  };
}

const DAY: Look = { dark: 0, top: [1, 1, 1], bottom: [1, 1, 1], warm: [0, 0, 0], warmth: 0, cool: 0, coolIn: [0, 0, 0], coolOut: [0, 0, 0], sun: 0, rays: null, flash: null };
let rays: HTMLCanvasElement | null = null;
function night(): Look {
  if (!rays) {
    rays = document.createElement("canvas");
    rays.width = 64;
    rays.height = 48;
    const pen = rays.getContext("2d")!, fade = pen.createLinearGradient(0, 0, 64, 48);
    fade.addColorStop(0, "rgba(255, 220, 150, 0.8)");
    fade.addColorStop(1, "rgba(255, 220, 150, 0)");
    pen.fillStyle = fade;
    pen.fillRect(0, 0, 64, 48);
  }
  return {
    dark: 0.8, top: [0.35, 0.4, 0.6], bottom: [0.5, 0.45, 0.6], warm: [0.8, 0.4, 0.2], warmth: 0.5, cool: 0.2, coolIn: [0.2, 0.3, 0.5], coolOut: [0, 0.1, 0.3], sun: 0.4, rays,
    flash: { level: 0.3, x: 0.7, y: 0.2, wide: 0.6, high: 0.5, middle: 0.4, colors: [[1, 1, 1], [0.6, 0.7, 1], [0, 0, 0]] },
  };
}

/** What the world is drawn with besides the map: pictures, shapes and text, in each of the ways they are laid over each other. */
function things(ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement, faint: HTMLCanvasElement): void {
  const world = worldContext()!;
  ctx.drawImage(sprite, 60, 60);
  ctx.drawImage(sprite, 4, 4, 40, 40, 130, 60, 57, 71);
  ctx.save();
  ctx.translate(260, 100);
  ctx.rotate(0.6);
  ctx.globalAlpha = 0.7;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sprite, -30, -40, 60, 80);
  ctx.restore();
  for (const [i, operation] of (["lighter", "screen", "multiply", "source-atop", "lighten", "destination-out"] as const).entries()) {
    ctx.save();
    ctx.globalCompositeOperation = operation;
    ctx.globalAlpha = 0.8;
    ctx.drawImage(sprite, 60 + i * 90, 160);
    ctx.fillStyle = "rgba(90, 160, 220, 0.5)";
    ctx.fillRect(60 + i * 90, 240, 50, 20.5);
    ctx.restore();
  }
  const fade = ctx.createRadialGradient(150, 360, 0, 150, 360, 60);
  fade.addColorStop(0, "rgba(255, 220, 120, 0.9)");
  fade.addColorStop(0.5, "rgba(255, 90, 40, 0.4)");
  fade.addColorStop(1, "rgba(255, 40, 0, 0)");
  ctx.fillStyle = fade;
  ctx.fillRect(90, 300, 120, 120);
  const tiles = ctx.createPattern(faint, "repeat")!;
  ctx.fillStyle = tiles;
  ctx.fillRect(240, 300, 130, 90);
  ctx.fillStyle = "rgba(20, 30, 60, 0.6)";
  ctx.beginPath();
  ctx.ellipse(450, 350, 50, 24, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffcc44";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(560, 350, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(610, 310);
  ctx.lineTo(690, 390);
  ctx.stroke();
  ctx.font = "16px sans-serif";
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#000000";
  ctx.fillStyle = "#ffffff";
  ctx.strokeText("A name over someone", 60, 470);
  ctx.fillText("A name over someone", 60, 470);
  ctx.fillStyle = "rgba(230, 240, 255, 0.6)";
  const n = 20, xs = Array.from({ length: n }, (_, i) => 260 + i * 15), ys = xs.map((x) => 470 + 20 * Math.sin(x / 40)), half = xs.map((_, i) => 5 * Math.sin((i / (n - 1)) * Math.PI));
  world.ribbon(xs, ys, half.map(() => 0), half, n, 1);
}

const page = window as any;
const errors: string[] = (page.__errors = []);
const said = console.error.bind(console);
console.error = (...args: unknown[]) => { errors.push(args.map(String).join(" ")); said(...args); };
window.addEventListener("error", (e) => errors.push(e.message));
window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));
page.__cases = Object.keys(CASES);

const game = document.getElementById("game") as HTMLCanvasElement;
game.width = WIDTH;
game.height = HEIGHT;
const ctx = openGameContext(game)!, image = tileset(), any = chance(5);
const chunks = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;
const mapData: any = (page.mapData = {
  name: "bothways", width: CHUNK * 2, height: CHUNK * 2, tilewidth: TILE, tileheight: TILE, chunkSize: CHUNK, minTileX: 0, minTileY: 0, shadowLayerNames: ["Tree Shadow"], images: [image],
  tilesets: [{ name: "bothways", firstgid: 1, tilecount: SHEET * ROWS, columns: SHEET, tilewidth: TILE, tileheight: TILE, imagewidth: image.width, imageheight: image.height, image: "bothways.png", tiles: [{ id: SHEET * 4, animation: [{ tileid: SHEET * 4 + 1, duration: 100 }, { tileid: SHEET * 4 + 2, duration: 100 }] }] }],
  loadedChunks: new Map(chunks.map(([x, y]) => [`${x}-${y}`, chunkAt(x, y, any)])),
});
mapData.layerCuts = computeLayerCuts(mapData.loadedChunks.get("0-0").layers);
const row = (r: number) => Array.from({ length: SHEET }, (_, i) => r * SHEET + i);
setTileSnow({ bothways: [...row(0), ...row(2)] });
setTileWaves({ bothways: Object.fromEntries([...row(3).map((id) => [id, { style: "sway", strength: 80 }]), ...row(4).map((id) => [id, { style: "bend", strength: 60 }])]) });
setMap(mapData, [image]);

const sprite = document.createElement("canvas");
sprite.width = 48;
sprite.height = 64;
{
  const pen = sprite.getContext("2d")!, dots = chance(9);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 12; x++) {
    if (Math.hypot(x - 5.5, (y - 7.5) * 0.75) > 6) continue;
    pen.fillStyle = `rgba(${dots() * 255}, ${dots() * 255}, ${dots() * 255}, ${dots() < 0.2 ? 0.5 : 1})`;
    pen.fillRect(x * 4, y * 4, 4, 4);
  }
}
/** A picture beside itself without end, with faint steps. */
const faint = document.createElement("canvas");
faint.width = faint.height = 32;
{
  const pen = smoothContext(faint)!, fade = pen.createRadialGradient(16, 16, 0, 16, 16, 16);
  fade.addColorStop(0, "rgba(120, 200, 255, 0.3)");
  fade.addColorStop(1, "rgba(120, 200, 255, 0)");
  pen.fillStyle = fade;
  pen.fillRect(0, 0, 32, 32);
}

/** Draws a case, as the game does a frame, and gives its pixels. The clock stands still, a little later in each frame. */
let clock = 1000;
page.__draw = async (name: string, frames = 4): Promise<string> => {
  const { zoom, at, shift, snow, wind, night: dark, grey } = CASES[name]!, world = worldContext()!;
  let pixels: Uint8ClampedArray | null = null;
  clock = 1000;
  for (let frame = 0; frame < frames; frame++) {
    await new Promise((done) => requestAnimationFrame(done));
    clock += 137;
    seedSnowCover(snow, clock);
    clearGameCanvas(ctx);
    const offset: [number, number] = [-at[0], -at[1]];
    const map = (phase: "below" | "above") => {
      ctx.setTransform(zoom, 0, 0, zoom, 0, 0);
      renderMapPass({
        phase, target: ctx, offsetX: offset[0], offsetY: offset[1], visibleChunks: chunks.map(([x, y]) => ({ x, y })), cuts: mapData.layerCuts, clip: { minX: 8, minY: 0, maxX: 1000, maxY: 1000 },
        shadow: dark ? null : { offsetX: 6, offsetY: 4, alpha: 0.4 }, chunkAlpha: (key) => (key === "1-0" ? 0.8 : 1), isLayerVisible: null,
        occluders: [[at[0] + 40, at[1] + 40, at[0] + 100, at[1] + 120, at[1] + 110], [at[0] + 180, at[1] + 90, at[0] + 240, at[1] + 200, at[1] + 190]],
        now: clock, wind, snow, ...(shift ? { shift } : {}), onto: world.framebufferOf(phase === "below" ? "scene" : "over"),
      });
    };
    map("below");
    world.shift(shift?.x ?? 0, shift?.y ?? 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    things(ctx, sprite, faint);
    world.onto("worn", true);
    ctx.drawImage(sprite, 700, 60);
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "rgba(160, 80, 255, 0.6)";
    ctx.fillRect(690, 70, 40, 60);
    ctx.globalCompositeOperation = "source-over";
    world.onto("scene");
    world.lay("worn");
    world.shift(0, 0);
    world.onto("over", true);
    map("above");
    world.onto("covers", true);
    ctx.drawImage(sprite, 640, 160);
    world.onto("over");
    world.lay("covers", "destination-out");
    if (dark) {
      for (const layer of ["dodge", "lift", "light"] as const) {
        world.onto(layer, true);
        for (const [x, y, r] of [[200, 200, 160], [620, 420, 240]] as const) {
          const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
          glow.addColorStop(0, `rgba(255, 200, 120, ${layer === "light" ? 0.2 : 0.7})`);
          glow.addColorStop(1, "rgba(255, 160, 60, 0)");
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = glow;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
          ctx.globalCompositeOperation = "source-over";
        }
      }
    }
    world.onto("scene");
    if (grey) world.fade(grey);
    world.lay("over", "source-over", grey);
    world.show(dark ? night() : DAY, { dodge: dark, lift: dark, light: dark });
    ctx.fillStyle = "#203040";
    ctx.fillRect(20, 720, 200, 12);
    ctx.fillText(name, 30, 700);
    world.flush();
    if (frame < frames - 1) continue;
    const copy = document.createElement("canvas");
    copy.width = WIDTH;
    copy.height = HEIGHT;
    const pen = copy.getContext("2d", { willReadFrequently: true })!;
    pen.drawImage(game, 0, 0);
    page.__picture = copy.toDataURL("image/png");
    pixels = pen.getImageData(0, 0, WIDTH, HEIGHT).data;
  }
  let text = "";
  for (let i = 0; i < pixels!.length; i += 0x8000) text += String.fromCharCode(...pixels!.subarray(i, i + 0x8000));
  return btoa(text);
};

/** Takes the card away, as when its driver starts anew, and waits until it is back. */
page.__lose = async () => {
  const was = getGL()!;
  if (was.webgpu) (was.gl as any).device.destroy();
  else was.gl.getExtension("WEBGL_lose_context")!.loseContext();
  for (let i = 0; i < 200 && (!getGL() || getGL() === was); i++) await new Promise((done) => setTimeout(done, 50));
};

/** Has the card say that it was told something wrong, as often as a wrong call in every frame does. */
page.__complain = () => {
  const { device } = getGL()!.gl as any;
  for (let i = 0; i < 12; i++) device.dispatchEvent(Object.assign(new Event("uncapturederror"), { error: { message: "made up" } }));
};

/** How the card is reached, once it can be drawn with. */
page.__way = (async () => {
  for (let i = 0; i < 200 && !getGL(); i++) await new Promise((done) => setTimeout(done, 50));
  const state = getGL();
  return state ? (state.webgpu ? "webgpu" : "webgl") : "none";
})();

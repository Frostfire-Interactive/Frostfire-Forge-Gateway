// The map render test's page (src/modules/maprender.test.ts). It draws a small fixture map with the game's own renderer,
// desktop or mobile as the URL asks (?renderer=), into the game's own canvases (game.html, game.css), frame by frame as
// renderer.ts does. The test then looks at what the browser put on the screen.
import { renderMapPass, setMap } from "../../webserver/public/js/core/glmap/index.js";
import { renderMapPass as renderMapPassMobile, setMap as setMapMobile } from "../../webserver/public/js/core/glmap-mobile/index.js";
import { MOBILE_RENDERER } from "../../webserver/public/js/core/renderpath.js";
import { clearGameCanvas, openGameContext } from "../../webserver/public/js/core/gamecanvas.js";
import { computeLayerCuts } from "../../webserver/public/js/core/layercuts.js";

type RGB = [number, number, number];
type Point = [number, number];

/** The fixture's colors: ground, a detail below the characters, a tile over them, and a character. */
export const COLORS = {
  ground: [40, 160, 60] as RGB,
  detail: [200, 60, 60] as RGB,
  covered: [60, 80, 220] as RGB,
  character: [250, 220, 40] as RGB,
};

const TILE = 16;
const CHUNK = 32;
const FRAMES = 10;

const errors: string[] = [];
const page = window as any;
page.__mapReady = false;
page.__mapErrors = errors;
page.__mapColors = COLORS;
// (in CSS px; the world is drawn with no camera offset, so a world px is a CSS px)
page.__mapPoints = {
  ground: [400, 400],
  detail: [64, 64],
  character: [210, 232],
  covered: [240, 200],
} as Record<keyof typeof COLORS, Point>;

/** An error as words: its stack, else its name and message. (Safari's DOMExceptions have an empty stack.) */
function describe(error: unknown): string {
  if (error instanceof Error || error instanceof DOMException) {
    const head = `${error.name}: ${error.message}`;
    return error instanceof Error && error.stack ? (error.stack.includes(error.message) ? error.stack : `${head}
${error.stack}`) : head;
  }
  return String(error) || "(an empty error)";
}

/**
 * An image, once loaded. Not by decoding it: Safari refuses to decode an image made from a data URL that is not on the
 * page (EncodingError), so the load event is waited for instead.
 */
async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  await new Promise<void>((done, fail) => {
    img.onload = () => done();
    img.onerror = () => fail(new Error(`the image ${src.slice(0, 40)}... did not load`));
    img.src = src;
  });
  return img;
}

const note = (what: string) => (...args: unknown[]) => errors.push(`${what}: ${args.map(String).join(" ")}`);
const consoleError = console.error.bind(console);
console.error = (...args: unknown[]) => (note("console.error")(...args), consoleError(...args));
window.addEventListener("error", (e) => errors.push(`error: ${e.message}`));
window.addEventListener("unhandledrejection", (e) => errors.push(`unhandled rejection: ${String(e.reason)}`));

// Any draw the graphics card refuses (a texture and sampler that do not match, a program that did not link): it draws
// nothing, and says so only through getError, so each draw is asked.
const drawArrays = WebGL2RenderingContext.prototype.drawArrays;
WebGL2RenderingContext.prototype.drawArrays = function (this: WebGL2RenderingContext, mode: number, first: number, count: number) {
  drawArrays.call(this, mode, first, count);
  const error = this.getError();
  if (error && errors.length < 20) errors.push(`WebGL error 0x${error.toString(16)} on a draw (${MOBILE_RENDERER ? "mobile" : "desktop"} renderer)`);
};

/** A tileset image: one solid tile per color, in a row. */
async function tilesetImage(colors: RGB[]): Promise<HTMLImageElement> {
  const canvas = document.createElement("canvas");
  canvas.width = TILE * colors.length;
  canvas.height = TILE;
  const g = canvas.getContext("2d")!;
  colors.forEach(([r, gr, b], i) => {
    g.fillStyle = `rgb(${r},${gr},${b})`;
    g.fillRect(i * TILE, 0, TILE, TILE);
  });
  return loadImage(canvas.toDataURL("image/png"));
}

/** One layer of the chunk: gid where (tx, ty) is in the rect, else 0 (all of it when no rect). */
function layer(name: string, zIndex: number, gid: number, rect?: [number, number, number, number]) {
  const data = new Array(CHUNK * CHUNK).fill(0);
  for (let ty = 0; ty < CHUNK; ty++) {
    for (let tx = 0; tx < CHUNK; tx++) {
      if (!rect || (tx >= rect[0] && ty >= rect[1] && tx < rect[2] && ty < rect[3])) data[ty * CHUNK + tx] = gid;
    }
  }
  return { name, zIndex, data };
}

function sized(canvas: HTMLCanvasElement): number {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  return dpr;
}

/** The colors at points (CSS px) of a screenshot of the page, scaled to its size. */
page.__pixels = async (dataUrl: string, points: Point[]) => {
  const img = await loadImage(dataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const scale = img.naturalWidth / window.innerWidth;
  return points.map(([x, y]) => [...g.getImageData(Math.floor(x * scale), Math.floor(y * scale), 1, 1).data]);
};

async function main(): Promise<void> {
  if (!document.createElement("canvas").getContext("webgl2")) errors.push("WebGL2 is not available in this browser");
  const game = document.getElementById("game") as HTMLCanvasElement | null;
  const above = document.getElementById("game-above") as HTMLCanvasElement | null;
  if (!game || !above) {
    errors.push(`game.html has no ${game ? "" : "#game "}${above ? "" : "#game-above"} canvas`);
    page.__mapReady = true;
    return;
  }
  const ctx = openGameContext(game)!;
  const aboveCtx = above.getContext("2d")!;
  const dpr = sized(game);
  sized(above);

  const colors = [COLORS.ground, COLORS.detail, COLORS.covered];
  const image = await tilesetImage(colors);
  const layers = [
    layer("Ground", 0, 1),
    layer("Details", 1, 2, [2, 2, 6, 6]),
    layer("Above Player", 5, 3, [14, 10, 18, 14]),
  ];
  const mapData: any = {
    name: "maprender-fixture",
    width: CHUNK,
    height: CHUNK,
    tilewidth: TILE,
    tileheight: TILE,
    chunkSize: CHUNK,
    minTileX: 0,
    minTileY: 0,
    tilesets: [{ name: "fixture", firstgid: 1, tilecount: colors.length, columns: colors.length, tilewidth: TILE, tileheight: TILE, imagewidth: TILE * colors.length, imageheight: TILE, image: "fixture.png" }],
    loadedChunks: new Map([["0-0", { width: CHUNK, height: CHUNK, layers }]]),
  };
  mapData.layerCuts = computeLayerCuts(layers);
  page.mapData = mapData;
  if (MOBILE_RENDERER) setMapMobile(mapData, [image]);
  else setMap(mapData, [image]);

  const pass = (phase: "below" | "above", target: CanvasRenderingContext2D) => {
    const opts = {
      phase,
      target,
      offsetX: 0,
      offsetY: 0,
      visibleChunks: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }],
      cuts: mapData.layerCuts,
      clip: { minX: 0, minY: 0, maxX: CHUNK * TILE, maxY: CHUNK * TILE },
      shadow: null,
      chunkAlpha: () => 1,
      isLayerVisible: null,
      occluders: [] as Array<[number, number, number, number, number]>,
      now: performance.now(),
      wind: 0,
      snow: 0,
    };
    if (MOBILE_RENDERER) renderMapPassMobile(opts);
    else renderMapPass(opts);
  };

  // As renderer.ts's animationLoop: the game canvas cleared, the map under the characters, a character, then the map over
  // them on the canvas above.
  const frame = () => {
    clearGameCanvas(ctx);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    pass("below", ctx);
    const [r, g, b] = COLORS.character;
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(200, 180, 50, 60);
    aboveCtx.setTransform(1, 0, 0, 1, 0, 0);
    aboveCtx.clearRect(0, 0, above.width, above.height);
    aboveCtx.setTransform(ctx.getTransform());
    aboveCtx.imageSmoothingEnabled = false;
    pass("above", aboveCtx);
  };

  for (let i = 0; i < FRAMES; i++) {
    try {
      frame();
    } catch (error) {
      errors.push(`frame ${i}: ${describe(error)}`);
      break;
    }
    await new Promise((done) => requestAnimationFrame(() => done(null)));
  }
  page.__mapReady = true;
  // (?loop=1: keeps drawing, to look at it by hand)
  if (new URLSearchParams(location.search).get("loop") === "1") {
    const again = () => (frame(), requestAnimationFrame(again));
    requestAnimationFrame(again);
  }
}

main().catch((error) => {
  errors.push(`setup: ${describe(error)}`);
  page.__mapReady = true;
});

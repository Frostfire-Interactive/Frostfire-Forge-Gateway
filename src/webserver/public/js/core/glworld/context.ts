// The game's canvas on the graphics card (renderpath.ts WEBGL_RENDERER). It takes the calls of a 2D canvas, so what draws the
// world does not know the difference: pictures and filled rects are gathered and sent on together (batch.ts), shapes and
// text are painted once and then drawn as pictures (shapes.ts). The map is drawn on the same canvas (glmap).
// A frame is drawn on layers (layers.ts), which lie over each other as the canvases of the 2D renderer do on the page, and is
// shown with the light that is on it (passes.ts).
import { getGL, getGeneration, sendDrawn, shareCanvas } from "../glmap/context.js";
import { Batch, BATCH_GPU, FADE, lay, layingOf } from "./batch.js";
import { colorOf } from "./color.js";
import { Layers, type LayerName } from "./layers.js";
import { LAY_GPU, Passes, type Grey, type Look } from "./passes.js";
import { ON_PAGE, Pictures } from "./pictures.js";
import { Ribbons } from "./ribbon.js";
import { nothing, placed, reachRect, scaleOf, times, type Box, type Matrix } from "./placing.js";
import { GRADE_GPU, RIBBON_GPU } from "./wgsl.js";
import { boxOf, circleOf, evenly, follow, followPattern, hazeKey, inkKey, lineKey, lineOf, Path, placeKey, ringOf, roundFade, shapeOf, sliceOf, spillOf, take, tileOf, type Brush } from "./shapes.js";

type Clip = { path: Path; rule: CanvasFillRule };
type State = Brush & { m: Matrix; alpha: number; operation: GlobalCompositeOperation; smooth: boolean; quality: ImageSmoothingQuality; clips: readonly Clip[] };

const STILL: Matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const start = (): State => ({
  m: STILL, alpha: 1, operation: "source-over", smooth: true, quality: "low", clips: [],
  fill: "#000000", stroke: "#000000", lineWidth: 1, lineCap: "butt", lineJoin: "miter", miterLimit: 10, dash: [], dashOffset: 0,
  font: "10px sans-serif", align: "start", baseline: "alphabetic", shadowColor: "rgba(0, 0, 0, 0)", shadowBlur: 0, shadowX: 0, shadowY: 0, filter: "none",
});

/** Up to this size a shape is painted without the graphics card, which would take longer to hand it over. */
const SMALL = 256;
/** Texts whose size is remembered. */
const MEASURED = 1000;

/** The calls of a 2D canvas that the world makes. One it does not know is an error when the project is checked, not in the game. */
export type WorldCalls = Pick<CanvasRenderingContext2D, "canvas" | "save" | "restore" | "getTransform" | "setTransform" | "resetTransform" | "transform" | "translate" | "scale" | "rotate"
  | "globalAlpha" | "globalCompositeOperation" | "imageSmoothingEnabled" | "imageSmoothingQuality" | "filter" | "fillStyle" | "strokeStyle" | "lineWidth" | "lineCap" | "lineJoin" | "miterLimit"
  | "lineDashOffset" | "setLineDash" | "getLineDash" | "font" | "textAlign" | "textBaseline" | "shadowColor" | "shadowBlur" | "shadowOffsetX" | "shadowOffsetY" | "drawImage" | "fillRect" | "clearRect"
  | "strokeRect" | "beginPath" | "closePath" | "moveTo" | "lineTo" | "quadraticCurveTo" | "bezierCurveTo" | "arc" | "arcTo" | "ellipse" | "rect" | "roundRect" | "fill" | "stroke" | "clip"
  | "fillText" | "strokeText" | "measureText" | "createLinearGradient" | "createRadialGradient" | "createPattern" | "getContextAttributes">;

/** (used again for every turned picture: a battle has thousands in every frame) */
const turned = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

export class WorldContext implements WorldCalls {
  private s = start();
  private readonly saved: State[] = [];
  private path = new Path();
  private batch: Batch | null = null;
  private pictures: Pictures | null = null;
  private layers: Layers | null = null;
  private passes: Passes | null = null;
  private ribbons: Ribbons | null = null;
  /** What is drawn on now; null is the canvas itself. */
  private on: LayerName | null = null;
  private generation = -1;
  /** Whether there is something the light leaves as it is in this frame (unlit), and the scene was kept for it. */
  private kept: "drawn" | "kept" | null = null;
  private small: CanvasRenderingContext2D | null = null;
  private large: CanvasRenderingContext2D | null = null;
  /** What is painted for this frame alone: a small canvas for what is small, and one as large as the screen. */
  private readonly sheets: { few?: CanvasRenderingContext2D; many?: CanvasRenderingContext2D } = {};
  /** The part of the screen for which something painted waits to be sent on, and the place of the canvas it is on. */
  private waiting: Waiting | null = null;
  private strip: CanvasRenderingContext2D | null = null;
  private readonly sizes = new Map<string, TextMetrics>();
  /** Shapes painted anew, for measuring. */
  painted = 0;

  constructor(readonly canvas: HTMLCanvasElement) {}

  /** What was sent to the card since the game began: calls, pictures, and shapes that were painted for it. */
  get counts(): { draws: number; uploads: number; painted: number } {
    return { draws: this.batch?.draws ?? 0, uploads: this.pictures?.uploads ?? 0, painted: this.painted };
  }

  /** Begins a new frame: a black scene. */
  begin(): void {
    if (!this.ready()) return;
    this.batch!.drop();
    this.wipe();
    this.pictures!.begin();
    this.kept = null;
    this.onto("scene", true);
  }

  /** Has what follows drawn on a layer, emptied first when `empty`; null for the canvas, over the frame that is shown. */
  onto(name: LayerName | null, empty = false): void {
    if (!this.ready()) return;
    this.hand();
    const layer = name && this.layers!.get(name);
    this.batch!.onto(layer);
    this.on = name;
    if (empty && layer) { this.batch!.drop(); this.layers!.wipe(layer); }
  }

  /** For what draws on a layer with WebGL itself (glmap). */
  framebufferOf(name: LayerName): WebGLFramebuffer | null { return this.ready() ? this.layers!.get(name).framebuffer : null; }

  /** Lays a layer over the one that is drawn on ("source-over"), or takes away from that what it hides ("destination-out"). */
  lay(name: LayerName, operation: "source-over" | "destination-out" = "source-over", grey: Grey | null = null): void {
    if (!this.ready()) return;
    const layer = this.layers!.get(name);
    this.drain();
    this.batch!.aim();
    this.passes!.lay(layer, layingOf(operation), grey);
  }

  /** Takes the colors of all that is on the scene. */
  fade(grey: Grey): void {
    if (!this.ready()) return;
    const scene = this.layers!.get("scene");
    this.onto("spare");
    this.drain();
    this.batch!.aim();
    this.passes!.lay(scene, null, grey);
    this.layers!.swap("scene", "spare");
    this.onto("scene");
  }

  /** Shows the scene, as it is lit. What is drawn after that goes over it. `lights`: which of the layers with light there are. */
  show(look: Look, lights: { dodge: boolean; lift: boolean; light: boolean }): void {
    if (!this.ready()) return;
    const layer = (name: "dodge" | "lift" | "light") => (lights[name] ? this.layers!.get(name) : null);
    const scene = this.layers!.get("scene"), lit = { dodge: layer("dodge"), lift: layer("lift"), light: layer("light") };
    this.onto(null);
    this.batch!.aim();
    this.passes!.show(scene, look, lit, this.kept === "kept" ? this.layers!.get("kept") : scene);
  }

  /** Draws on whole pixels, not moved with the world. */
  still(draw: () => void): void {
    if (!this.ready()) return draw();
    const { x, y } = this.batch!.moved;
    this.shift(0, 0);
    draw();
    this.shift(x, y);
  }

  /** Draws what the light leaves as it is, at night too, and what is drawn over it later hides as ever. False where it cannot: on a layer. */
  unlit(draw: () => void): boolean {
    if (!this.ready() || this.batch!.clear) return false;
    this.hand();
    this.batch!.unlit = true;
    draw();
    this.hand();
    this.batch!.unlit = false;
    this.kept ??= "drawn";
    return true;
  }

  /** Before the weather is drawn over the scene: it too leaves that as it is (show). */
  keep(): void {
    if (!this.ready() || !this.kept) return;
    this.onto("kept");
    this.drain();
    this.batch!.aim();
    this.passes!.lay(this.layers!.get("scene"), null);
    this.onto("scene");
    this.kept = "kept";
  }

  /** The world is drawn on whole pixels. What is drawn from here on is moved by this much of one, as the graphics card draws it: to where it is. */
  shift(x: number, y: number): void {
    if (!this.ready()) return;
    // (what waits was painted where the others are)
    this.hand();
    this.batch!.move(x, y);
  }

  /** Sends on what was gathered: before something else draws on the canvas or reads it, and at the end of a frame. */
  flush(): void {
    if (!this.ready()) return;
    this.drain();
    sendDrawn();
  }

  private drain(): void {
    this.hand();
    this.batch!.flush();
  }

  /** Whether the card can be drawn on. What was kept on it is made again after it was lost. */
  private ready(): boolean {
    const state = getGL();
    if (!state) return false;
    if (this.generation === getGeneration()) return true;
    this.generation = getGeneration();
    const batch = (this.batch = new Batch(state.gl, this.canvas));
    this.layers = new Layers(state.gl, this.canvas);
    this.passes = new Passes(state.gl);
    this.ribbons = new Ribbons(state.gl);
    this.pictures = new Pictures(state.gl, () => batch.flush());
    return true;
  }

  getContextAttributes(): CanvasRenderingContext2DSettings { return { alpha: false }; }

  // The state

  save(): void { this.saved.push({ ...this.s }); }
  restore(): void { const was = this.saved.pop(); if (was) this.s = was; }

  getTransform(): DOMMatrix { const { a, b, c, d, e, f } = this.s.m; return new DOMMatrix([a, b, c, d, e, f]); }
  setTransform(a?: number | DOMMatrix2DInit, b?: number, c?: number, d?: number, e?: number, f?: number): void {
    if (typeof a === "number") { this.move({ a, b: b!, c: c!, d: d!, e: e!, f: f! }); return; }
    const m = a ?? {};
    this.move({ a: m.a ?? m.m11 ?? 1, b: m.b ?? m.m12 ?? 0, c: m.c ?? m.m21 ?? 0, d: m.d ?? m.m22 ?? 1, e: m.e ?? m.m41 ?? 0, f: m.f ?? m.m42 ?? 0 });
  }
  resetTransform(): void { this.s.m = STILL; }
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void { this.move(times(this.s.m, { a, b, c, d, e, f })); }
  translate(x: number, y: number): void { const { m } = this.s; this.move({ ...m, e: m.a * x + m.c * y + m.e, f: m.b * x + m.d * y + m.f }); }
  scale(x: number, y: number): void { const { a, b, c, d, e, f } = this.s.m; this.move({ a: a * x, b: b * x, c: c * y, d: d * y, e, f }); }
  rotate(by: number): void { const cos = Math.cos(by), sin = Math.sin(by); this.transform(cos, sin, -sin, cos, 0, 0); }
  /** (a transform with something in it that is no number changes nothing, as on a 2D canvas) */
  private move(m: Matrix): void { if (Number.isFinite(m.a + m.b + m.c + m.d + m.e + m.f)) this.s.m = m; }

  get globalAlpha(): number { return this.s.alpha; }
  set globalAlpha(to: number) { if (to >= 0 && to <= 1) this.s.alpha = +to; }
  get globalCompositeOperation(): GlobalCompositeOperation { return this.s.operation; }
  set globalCompositeOperation(to: GlobalCompositeOperation) { this.s.operation = to; }
  get imageSmoothingEnabled(): boolean { return this.s.smooth; }
  set imageSmoothingEnabled(to: boolean) { this.s.smooth = to; }
  get imageSmoothingQuality(): ImageSmoothingQuality { return this.s.quality; }
  set imageSmoothingQuality(to: ImageSmoothingQuality) { this.s.quality = to; }
  get filter(): string { return this.s.filter; }
  set filter(to: string) { this.s.filter = to || "none"; }
  get fillStyle(): Brush["fill"] { return this.s.fill; }
  set fillStyle(to: Brush["fill"]) { if (typeof to !== "string" || colorOf(to)) this.s.fill = to; }
  get strokeStyle(): Brush["stroke"] { return this.s.stroke; }
  set strokeStyle(to: Brush["stroke"]) { if (typeof to !== "string" || colorOf(to)) this.s.stroke = to; }
  get lineWidth(): number { return this.s.lineWidth; }
  set lineWidth(to: number) { if (to > 0 && Number.isFinite(to)) this.s.lineWidth = to; }
  get lineCap(): CanvasLineCap { return this.s.lineCap; }
  set lineCap(to: CanvasLineCap) { this.s.lineCap = to; }
  get lineJoin(): CanvasLineJoin { return this.s.lineJoin; }
  set lineJoin(to: CanvasLineJoin) { this.s.lineJoin = to; }
  get miterLimit(): number { return this.s.miterLimit; }
  set miterLimit(to: number) { if (to > 0 && Number.isFinite(to)) this.s.miterLimit = to; }
  get lineDashOffset(): number { return this.s.dashOffset; }
  set lineDashOffset(to: number) { if (Number.isFinite(to)) this.s.dashOffset = to; }
  setLineDash(dash: Iterable<number>): void { this.s.dash = [...dash]; }
  getLineDash(): number[] { return [...this.s.dash]; }
  get font(): string { return this.s.font; }
  set font(to: string) { this.s.font = to; }
  get textAlign(): CanvasTextAlign { return this.s.align; }
  set textAlign(to: CanvasTextAlign) { this.s.align = to; }
  get textBaseline(): CanvasTextBaseline { return this.s.baseline; }
  set textBaseline(to: CanvasTextBaseline) { this.s.baseline = to; }
  get shadowColor(): string { return this.s.shadowColor; }
  set shadowColor(to: string) { if (colorOf(to)) this.s.shadowColor = to; }
  get shadowBlur(): number { return this.s.shadowBlur; }
  set shadowBlur(to: number) { if (to >= 0 && Number.isFinite(to)) this.s.shadowBlur = to; }
  get shadowOffsetX(): number { return this.s.shadowX; }
  set shadowOffsetX(to: number) { if (Number.isFinite(to)) this.s.shadowX = to; }
  get shadowOffsetY(): number { return this.s.shadowY; }
  set shadowOffsetY(to: number) { if (Number.isFinite(to)) this.s.shadowY = to; }

  // Pictures and rects

  drawImage(source: CanvasImageSource, ...at: number[]): void {
    const { s } = this;
    if (s.alpha === 0 || !this.ready()) return;
    let width: number, height: number;
    if (source instanceof HTMLImageElement) {
      if (!source.complete) return;
      width = source.naturalWidth;
      height = source.naturalHeight;
    } else ({ width, height } = source as HTMLCanvasElement);
    if (!width || !height) return;
    const p = placed(at, width, height);
    if (!p) return;
    const { m } = s, box = nothing();
    reachRect(box, m, p.x, p.y, p.w, p.h);
    if (!this.seen(box)) return;
    const spot = this.plain() ? this.pictures!.of(source as HTMLCanvasElement, width, height) : null;
    if (!spot) {
      this.paint(box, spillOf(s, m, false), null, (pen, left, top) => {
        pen.imageSmoothingEnabled = s.smooth;
        pen.imageSmoothingQuality = s.quality;
        this.place(pen, left, top);
        pen.drawImage(source, p.sx, p.sy, p.sw, p.sh, p.x, p.y, p.w, p.h);
      });
      return;
    }
    // (a 2D canvas smooths the edges of a picture that is turned or thinner than a pixel, and of no other)
    const level = (m.b === 0 && m.c === 0) || (m.a === 0 && m.d === 0), thin = box.right - box.left < 1 || box.bottom - box.top < 1;
    this.before(box);
    this.batch!.add(m, p.x, p.y, p.w, p.h, s.alpha, this.laid(), !level || thin, spot.texture, spot.x + p.sx, spot.y + p.sy, p.sw, p.sh, s.smooth);
  }

  /** Draws the square of `side` at (sx, sy) of a picture `size` large at (x, y), as drawImage would, without the steps that only
   *  other pictures need: a battle has thousands of particles in every frame. False when it is no such simple case. */
  drawSquare(source: HTMLCanvasElement, sx: number, sy: number, side: number, x: number, y: number, size: number): boolean {
    const { s } = this, { m } = s;
    if (m.b !== 0 || m.c !== 0 || !(m.a * size >= 1) || !(m.d * size >= 1) || !this.ready() || !this.plain()) return false;
    if (s.alpha === 0) return true;
    const left = m.a * x + m.e, top = m.d * y + m.f, right = left + m.a * size, bottom = top + m.d * size;
    if (!(right > 0 && bottom > 0 && left < this.canvas.width && top < this.canvas.height)) return true;
    const spot = this.pictures!.of(source, source.width, source.height);
    if (!spot) return false;
    if (this.waiting) this.before({ left, top, right, bottom });
    this.batch!.add(m, x, y, size, size, s.alpha, this.laid(), false, spot.texture, spot.x + sx, spot.y + sy, side, side, s.smooth);
    return true;
  }

  /** Draws the square of `side` at (sx, sy) of a picture `length` by `width` large with its middle at (cx, cy), turned by the angle
   *  with this cosine and sine. False when it is no such simple case. */
  drawTurned(source: HTMLCanvasElement, sx: number, sy: number, side: number, cx: number, cy: number, length: number, width: number, cos: number, sin: number): boolean {
    const { s } = this, { m } = s;
    if (!this.ready() || !this.plain()) return false;
    if (s.alpha === 0) return true;
    const x = m.a * cx + m.c * cy + m.e, y = m.b * cx + m.d * cy + m.f, far = (length + width) * 0.5 * (Math.abs(m.a) + Math.abs(m.b) + Math.abs(m.c) + Math.abs(m.d));
    if (!(x + far > 0 && y + far > 0 && x - far < this.canvas.width && y - far < this.canvas.height)) return true;
    const spot = this.pictures!.of(source, source.width, source.height);
    if (!spot) return false;
    if (this.waiting) this.before({ left: x - far, top: y - far, right: x + far, bottom: y + far });
    turned.a = m.a * cos + m.c * sin; turned.b = m.b * cos + m.d * sin; turned.c = m.c * cos - m.a * sin; turned.d = m.d * cos - m.b * sin; turned.e = x; turned.f = y;
    this.batch!.add(turned, -length / 2, -width / 2, length, width, s.alpha, this.laid(), false, spot.texture, spot.x + sx, spot.y + sy, side, side, true);
    return true;
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    const { s } = this;
    if (!Number.isFinite(x + y + w + h) || !w || !h || s.alpha === 0 || !this.ready()) return;
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    const box = nothing();
    reachRect(box, s.m, x, y, w, h);
    if (!this.seen(box)) return;
    const plain = this.plain(), color = typeof s.fill === "string" && plain ? colorOf(s.fill) : null, fade = plain ? roundFade(s.fill) : null;
    if (fade) {
      const { texture, row } = this.pictures!.fade(fade.key, () => this.colors(fade.stops));
      this.before(box);
      this.batch!.fade(s.m, x, y, w, h, s.alpha * fade.alpha, this.laid(), texture, row, [(x - fade.x) / fade.radius, (y - fade.y) / fade.radius, w / fade.radius, h / fade.radius]);
      return;
    }
    if (color) {
      this.before(box);
      if (color[3] > 0) this.batch!.add(s.m, x, y, w, h, s.alpha, this.laid(), true, null, 0, 0, 0, 0, false, color[0], color[1], color[2], color[3]);
      return;
    }
    const tile = plain ? tileOf(s.fill, x, y, w, h) : null;
    if (tile) {
      this.before(box);
      this.batch!.tile(s.m, x, y, w, h, s.alpha, this.laid(), this.pictures!.tile(tile.image), tile.part);
      return;
    }
    this.shape(rectPath(s.m, x, y, w, h), "nonzero", false);
  }

  /** (the scene is opaque: cleared, it is black) */
  clearRect(x: number, y: number, w: number, h: number): void {
    this.save();
    Object.assign(this.s, { fill: "#000000", alpha: 1, operation: this.on && this.layers?.get(this.on).clear ? "destination-out" : "source-over", shadowColor: "rgba(0, 0, 0, 0)", filter: "none" });
    this.fillRect(x, y, w, h);
    this.restore();
  }

  strokeRect(x: number, y: number, w: number, h: number): void { this.shape(rectPath(this.s.m, x, y, w, h), "nonzero", true); }

  // Shapes

  beginPath(): void { this.path = new Path(); }
  closePath(): void { this.path.add("closePath", this.s.m, []); }
  moveTo(...at: [number, number]): void { this.path.add("moveTo", this.s.m, at); }
  lineTo(...at: [number, number]): void { this.path.add("lineTo", this.s.m, at); }
  quadraticCurveTo(...at: [number, number, number, number]): void { this.path.add("quadraticCurveTo", this.s.m, at); }
  bezierCurveTo(...at: [number, number, number, number, number, number]): void { this.path.add("bezierCurveTo", this.s.m, at); }
  arc(...at: [number, number, number, number, number, boolean?]): void { this.path.add("arc", this.s.m, at); }
  arcTo(...at: [number, number, number, number, number]): void { this.path.add("arcTo", this.s.m, at); }
  ellipse(...at: [number, number, number, number, number, number, number, boolean?]): void { this.path.add("ellipse", this.s.m, at); }
  rect(...at: [number, number, number, number]): void { this.path.add("rect", this.s.m, at); }
  roundRect(...at: [number, number, number, number, (number | DOMPointInit | Iterable<number | DOMPointInit>)?]): void { this.path.add("roundRect", this.s.m, at); }

  fill(path?: Path2D | CanvasFillRule, rule?: CanvasFillRule): void {
    if (typeof path === "object") { this.whole((pen) => pen.fill(path, rule)); return; }
    this.shape(this.path, path ?? "nonzero", false);
  }
  stroke(path?: Path2D): void {
    if (path) this.whole((pen) => pen.stroke(path));
    else this.shape(this.path, "nonzero", true);
  }
  clip(path?: Path2D | CanvasFillRule, rule?: CanvasFillRule): void {
    if (typeof path === "object") { console.warn("glworld: a clip by a Path2D is not drawn", rule); return; }
    this.s.clips = [...this.s.clips, { path: this.path, rule: path ?? "nonzero" }];
  }

  private shape(path: Path, rule: CanvasFillRule, stroked: boolean): void {
    const { s } = this, ink = stroked ? s.stroke : s.fill;
    if (!path.commands.length || s.alpha === 0 || !this.ready()) return;
    if (this.simple(path, ink, stroked)) return;
    this.paint(path.box, spillOf(s, s.m, stroked), (left, top) => {
      const color = inkKey(ink, s.m, left, top);
      return color && `${stroked ? `s${lineKey(s)}${shapeOf(s.m)}` : `f${rule}`}/${color}/${hazeKey(s)}/${path.key(left, top)}`;
    }, (pen, left, top) => {
      path.say(pen, left, top);
      this.place(pen, left, top);
      if (stroked) pen.stroke();
      else pen.fill(rule);
    });
  }

  /** Has the card draw a line, a circle, a ring, a slice or a turned rect in one color by itself: rain and snow are hundreds of them, and the ground
   *  a boss marks is as large as the screen and looks different in every frame. False when it is anything else. */
  private simple(path: Path, ink: Brush["fill"], stroked: boolean): boolean {
    const { s } = this, color = typeof ink === "string" && !(stroked && s.dash.length) && this.plain() ? colorOf(ink) : null;
    if (!color) return false;
    const wide = stroked ? s.lineWidth * scaleOf(s.m) : 0, circle = circleOf(path);
    if (circle) {
      if (stroked && (!evenly(s.m) || circle.radius <= wide / 2)) return false;
      const { x, y } = circle, radius = circle.radius + wide / 2, box = { left: x - radius, top: y - radius, right: x + radius, bottom: y + radius };
      if (!this.seen(box) || !(radius > 0)) return true;
      this.before(box);
      this.batch!.round(x, y, radius, wide, s.alpha, this.laid(), ...color);
      return true;
    }
    const ring = ringOf(path);
    if (ring) {
      const { x, y, radius, hole } = ring, out = radius + wide / 2;
      if (stroked && hole <= wide / 2) return false;
      if (!(radius > 0) || !this.seen({ left: x - out, top: y - out, right: x + out, bottom: y + out })) return true;
      this.before({ left: x - out, top: y - out, right: x + out, bottom: y + out });
      if (stroked) for (const edge of [radius, hole]) this.batch!.round(x, y, edge + wide / 2, wide, s.alpha, this.laid(), ...color);
      else if (radius > hole) this.batch!.round(x, y, radius, hole > 0 ? radius - hole : 0, s.alpha, this.laid(), ...color);
      return true;
    }
    const slice = sliceOf(path);
    if (slice) {
      const { x, y, radius, angle, half } = slice, out = radius + wide / 2, box = { left: x - out, top: y - out, right: x + out, bottom: y + out };
      if (!(radius > 0) || !this.seen(box)) return true;
      this.before(box);
      this.batch!.slice(x, y, radius, angle, half, wide, s.alpha, this.laid(), ...color);
      return true;
    }
    const turned = !stroked || s.lineJoin === "miter" ? boxOf(path) : null;
    if (turned && (!stroked || (evenly(s.m) && turned.w > wide && turned.h > wide))) {
      const { m, w, h } = turned, half = wide / 2, box = nothing();
      reachRect(box, m, -half, -half, w + wide, h + wide);
      if (!w || !h || !this.seen(box)) return true;
      this.before(box);
      const parts = stroked ? [[-half, -half, w + wide, wide], [-half, h - half, w + wide, wide], [-half, half, wide, h - wide], [w - half, half, wide, h - wide]] : [[0, 0, w, h]];
      for (const [px, py, pw, ph] of parts as [number, number, number, number][]) this.batch!.add(m, px, py, pw, ph, s.alpha, this.laid(), true, null, 0, 0, 0, 0, false, ...color);
      return true;
    }
    // (the round ends of a thick line show)
    const line = stroked && evenly(s.m) && (s.lineCap === "butt" || wide <= 2.5) ? lineOf(path) : null;
    if (!line) return false;
    const long = Math.hypot(line.toX - line.x, line.toY - line.y), a = (line.toX - line.x) / long, b = (line.toY - line.y) / long, past = s.lineCap === "butt" ? 0 : wide / 2;
    const m: Matrix = { a, b, c: -b, d: a, e: line.x, f: line.y }, box = nothing();
    reachRect(box, m, -past, -wide / 2, long + past * 2, wide);
    if (!this.seen(box)) return true;
    this.before(box);
    this.batch!.add(m, -past, -wide / 2, long + past * 2, wide, s.alpha, this.laid(), true, null, 0, 0, 0, 0, false, ...color);
    return true;
  }

  /** Draws ground a boss marks (batch.ts mark), in px of the map. False when it cannot be drawn here. */
  mark(kind: "disc" | "cone" | "lane", x: number, y: number, angle: number, long: number, across: number, shape: number, state: number, seconds: number, red: number, green: number, blue: number): boolean {
    const { s } = this, { m } = s;
    if (!this.ready() || !this.plain() || !evenly(m)) return false;
    const k = scaleOf(m), sx = m.a * x + m.c * y + m.e, sy = m.b * x + m.d * y + m.f, far = (kind === "lane" ? Math.hypot(long, across / 2) : long) * k + 20 * k, box = { left: sx - far, top: sy - far, right: sx + far, bottom: sy + far };
    if (s.alpha === 0 || !(long > 0) || !this.seen(box)) return true;
    this.before(box);
    this.batch!.mark(kind, sx, sy, angle + Math.atan2(m.b, m.a), long * k, across * k, shape, state, seconds, k, s.alpha, this.laid(), red, green, blue);
    return true;
  }

  /** Fills a band along a line, `wide` times as far to each side of its `n` places as (ox, oy) say there. */
  ribbon(xs: ArrayLike<number>, ys: ArrayLike<number>, ox: ArrayLike<number>, oy: ArrayLike<number>, n: number, wide: number): void {
    const { s } = this, color = typeof s.fill === "string" ? colorOf(s.fill) : null;
    if (!color || s.alpha === 0 || !this.ready()) return;
    this.drain();
    this.batch!.aim();
    lay(getGL()!.gl, "over");
    const alpha = color[3] * s.alpha, { x, y } = this.batch!.moved;
    this.ribbons!.draw(this.canvas, { ...s.m, e: s.m.e + x, f: s.m.f + y }, xs, ys, ox, oy, n, wide, [(color[0] / 255) * alpha, (color[1] / 255) * alpha, (color[2] / 255) * alpha, alpha]);
  }

  /** Paints something whose size is not known. */
  private whole(draw: (pen: CanvasRenderingContext2D) => void): void {
    if (!this.ready()) return;
    this.paint({ left: 0, top: 0, right: this.canvas.width, bottom: this.canvas.height }, 0, null, (pen, left, top) => { this.place(pen, left, top); draw(pen); });
  }

  // Text

  measureText(text: string): TextMetrics {
    const { font, align, baseline } = this.s, key = `${font}|${align}|${baseline}|${text}`;
    const have = this.sizes.get(key);
    if (have) return have;
    const pen = this.pen(1, 1);
    if (pen.font !== font) pen.font = font;
    pen.textAlign = align;
    pen.textBaseline = baseline;
    const size = pen.measureText(text);
    // (a font may still be on its way)
    if (document.fonts?.status === "loading") return size;
    if (this.sizes.size >= MEASURED) this.sizes.clear();
    this.sizes.set(key, size);
    return size;
  }
  fillText(text: string, x: number, y: number, most?: number): void { this.text(String(text), x, y, most, false); }
  strokeText(text: string, x: number, y: number, most?: number): void { this.text(String(text), x, y, most, true); }

  private text(text: string, x: number, y: number, most: number | undefined, stroked: boolean): void {
    const { s } = this, ink = stroked ? s.stroke : s.fill;
    if (!text || s.alpha === 0 || !Number.isFinite(x + y) || !this.ready()) return;
    const size = this.measureText(text), box = nothing(), loading = document.fonts?.status === "loading";
    reachRect(box, s.m, x - size.actualBoundingBoxLeft, y - size.actualBoundingBoxAscent, size.actualBoundingBoxLeft + size.actualBoundingBoxRight, size.actualBoundingBoxAscent + size.actualBoundingBoxDescent);
    this.paint(box, spillOf(s, s.m, stroked) + 1, (left, top) => {
      const color = loading ? null : inkKey(ink, s.m, left, top);
      return color && `t${stroked ? lineKey(s) : ""}/${color}/${hazeKey(s)}/${s.font},${s.align},${s.baseline},${most ?? ""}/${shapeOf(s.m)} ${placeKey(s.m, x, y, left, top)}/${text}`;
    }, (pen, left, top) => {
      this.place(pen, left, top);
      if (stroked) pen.strokeText(text, x, y, most);
      else pen.fillText(text, x, y, most);
    });
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradient { return follow(this.pen(1, 1).createLinearGradient(x0, y0, x1, y1), [x0, y0, x1, y1], []); }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): CanvasGradient { return follow(this.pen(1, 1).createRadialGradient(x0, y0, r0, x1, y1, r1), [x0, y0, x1, y1], [r0, r1]); }
  createPattern(image: CanvasImageSource, repeat: string | null): CanvasPattern | null { const made = this.pen(1, 1).createPattern(image, repeat); return made && followPattern(made, image, repeat); }

  // What is painted by a 2D canvas

  private pen(width: number, height: number): CanvasRenderingContext2D {
    if (width <= SMALL && height <= SMALL) return (this.small ??= sized(SMALL, SMALL, { willReadFrequently: true }));
    const { canvas } = (this.large ??= sized(width, height));
    if (canvas.width < width || canvas.height < height) { canvas.width = Math.max(canvas.width, width); canvas.height = Math.max(canvas.height, height); }
    return this.large;
  }

  /** The canvas for what is painted for this frame alone, with room for `box` of the screen next to what waits there. */
  private together(box: Box): Waiting {
    const was = this.waiting;
    if (was) {
      const { x, y, pen: { canvas } } = was;
      const both = { left: Math.min(was.box.left, box.left), top: Math.min(was.box.top, box.top), right: Math.max(was.box.right, box.right), bottom: Math.max(was.box.bottom, box.bottom) };
      const fits = both.left >= x && both.top >= y && both.right <= x + canvas.width && both.bottom <= y + canvas.height;
      // (two far apart are sent by themselves: what lies between them would go along)
      if (fits && areaOf(both) <= (areaOf(was.box) + areaOf(box)) * 1.5 + 4096) { was.box = both; return was; }
      this.hand();
    }
    const width = box.right - box.left, height = box.bottom - box.top;
    if (width <= SMALL && height <= SMALL) {
      const pen = (this.sheets.few ??= sized(SMALL, SMALL, { willReadFrequently: true }));
      // (in the middle, so that what comes next to it fits as well)
      return (this.waiting = { pen, x: box.left - ((SMALL - width) >> 1), y: box.top - ((SMALL - height) >> 1), box });
    }
    // (what is this large was cut to the screen)
    const pen = (this.sheets.many ??= sized(1, 1)), { canvas } = pen;
    if (canvas.width !== this.canvas.width || canvas.height !== this.canvas.height) { canvas.width = this.canvas.width; canvas.height = this.canvas.height; }
    return (this.waiting = { pen, x: 0, y: 0, box });
  }

  /** To be called before anything is drawn in `box` of the screen: what was painted there is drawn first. */
  private before(box: Box): void {
    const was = this.waiting?.box;
    if (was && box.left < was.right + 1 && box.right > was.left - 1 && box.top < was.bottom + 1 && box.bottom > was.top - 1) this.hand();
  }

  /** Sends on what was painted for this frame alone. */
  private hand(): void {
    if (!this.waiting) return;
    const { pen, x, y, box: { left, top, right, bottom } } = this.waiting, width = right - left, height = bottom - top;
    const spot = this.pictures!.pass(pen.canvas, left - x, top - y, width, height);
    this.batch!.add(STILL, left, top, width, height, 1, "source-over", false, spot.texture, spot.x, spot.y, width, height, false);
    this.wipe();
  }

  private wipe(): void {
    if (!this.waiting) return;
    const { pen, x, y, box } = this.waiting;
    pen.clearRect(box.left - x, box.top - y, box.right - box.left, box.bottom - box.top);
    this.waiting = null;
  }

  /** The colors of a fade side by side. */
  private colors(stops: readonly (readonly [number, string])[]): HTMLCanvasElement {
    const pen = (this.strip ??= sized(FADE, 1, { willReadFrequently: true })), along = pen.createLinearGradient(0.5, 0, FADE - 0.5, 0);
    for (const [at, color] of stops) along.addColorStop(at, color);
    pen.clearRect(0, 0, FADE, 1);
    pen.fillStyle = along;
    pen.fillRect(0, 0, FADE, 1);
    return pen.canvas;
  }

  /** Sets the transform for a pen on whose canvas (left, top) of the screen is the corner. */
  private place(pen: CanvasRenderingContext2D, left: number, top: number): void {
    const { a, b, c, d, e, f } = this.s.m;
    pen.setTransform(a, b, c, d, e - left, f - top);
  }

  /** Whether any of it is on the screen. */
  private seen(box: Box): boolean { return box.right > 0 && box.bottom > 0 && box.left < this.canvas.width && box.top < this.canvas.height; }

  /** Whether the card can draw it by itself: with no shadow, no filter and nothing cut off. */
  private plain(): boolean {
    const { s } = this;
    return s.clips.length === 0 && s.filter === "none" && (!(s.shadowBlur || s.shadowX || s.shadowY) || colorOf(s.shadowColor)![3] === 0);
  }

  private laid(): GlobalCompositeOperation {
    const { operation } = this.s;
    if (layingOf(operation) === "over" && operation !== "source-over" && operation !== "lighter" && !told.has(operation)) {
      told.add(operation);
      console.warn(`glworld: "${operation}" is drawn as "source-over"`);
    }
    return operation;
  }

  /** Has `draw` paint what lies in `box` of the screen, unless it was painted before under the name that `key` gives it, and draws it. */
  private paint(box: Box, spill: number, key: ((left: number, top: number) => string | null) | null, draw: (pen: CanvasRenderingContext2D, left: number, top: number) => void): void {
    const { s, canvas } = this;
    const all = { left: Math.floor(box.left - spill), top: Math.floor(box.top - spill), right: Math.ceil(box.right + spill), bottom: Math.ceil(box.bottom + spill) };
    if (!Number.isFinite(all.left + all.top + all.right + all.bottom) || !this.seen(all)) return;
    let { left, top, right, bottom } = all;
    const within = (l: number, t: number, r: number, b: number) => { left = Math.max(left, Math.floor(l)); top = Math.max(top, Math.floor(t)); right = Math.min(right, Math.ceil(r)); bottom = Math.min(bottom, Math.ceil(b)); };
    for (const { path, rule } of s.clips) if (rule === "nonzero") within(path.box.left, path.box.top, path.box.right, path.box.bottom);
    // (of a large one only what is on the screen)
    if (right - left > SMALL || bottom - top > SMALL) within(0, 0, canvas.width, canvas.height);
    const width = right - left, height = bottom - top;
    if (width <= 0 || height <= 0) return;
    const whole = !s.clips.length && left === all.left && top === all.top && right === all.right && bottom === all.bottom;
    const name = whole && key ? key(left, top) : null;
    let spot = name ? this.pictures!.stamp(name) : null;
    const kept = !spot && name && width <= ON_PAGE && height <= ON_PAGE && this.pictures!.worth(name);
    if (!spot && !kept && s.operation === "source-over") {
      // (what is painted for one frame alone waits for more of it, to be sent on in one go)
      this.painted++;
      const { pen, x, y } = this.together({ left, top, right, bottom });
      pen.save();
      for (const { path, rule } of s.clips) { path.say(pen, x, y); pen.clip(rule); }
      take(pen, s);
      pen.globalAlpha = s.alpha;
      draw(pen, x, y);
      pen.restore();
      return;
    }
    if (!spot) {
      const pen = this.pen(width, height);
      pen.save();
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, width, height);
      for (const { path, rule } of s.clips) { path.say(pen, left, top); pen.clip(rule); }
      take(pen, s);
      draw(pen, left, top);
      pen.restore();
      this.painted++;
      spot = kept ? this.pictures!.keep(name!, pen.canvas, width, height) : this.pictures!.pass(pen.canvas, 0, 0, width, height);
    }
    this.before({ left, top, right, bottom });
    this.batch!.add(STILL, left, top, width, height, s.alpha, this.laid(), false, spot.texture, spot.x, spot.y, width, height, false);
  }
}

const told = new Set<string>();
type Waiting = { pen: CanvasRenderingContext2D; x: number; y: number; box: Box };
const areaOf = (b: Box): number => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);

function sized(width: number, height: number, settings?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d", settings)!;
}

function rectPath(m: Matrix, x: number, y: number, w: number, h: number): Path {
  const path = new Path();
  path.add("rect", m, [x, y, w, h]);
  return path;
}

/** Opens a canvas as the world's, or returns null where the graphics card cannot be used: it is a canvas like any other then. */
export function openWorldContext(canvas: HTMLCanvasElement): WorldContext | null {
  return shareCanvas(canvas, [BATCH_GPU, LAY_GPU, GRADE_GPU, RIBBON_GPU]) ? new WorldContext(canvas) : null;
}

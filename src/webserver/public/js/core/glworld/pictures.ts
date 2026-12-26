// The pictures of the world on the graphics card. Small ones share a few large pages, so that hundreds of them are drawn in one
// call; a large one has a texture of its own.
import { changesOf } from "../picturechanges.js";
import { FADE } from "./batch.js";
import { Shelves } from "./placing.js";

type Source = HTMLImageElement | HTMLCanvasElement | ImageBitmap | OffscreenCanvas | HTMLVideoElement;

/** A page as wide and high as this, and how many there are at most. */
const PAGE = 2048, PAGES = 4;
/** The largest picture that goes on a page. */
export const ON_PAGE = 512;
/** What is drawn for one frame alone (a shape that changes all the time) goes here. */
const PASSING = 1024;
/** A texture of its own is let go when it was not drawn for this many frames. */
const UNUSED = 600;
/** Round fades kept (batch.ts). */
const FADES = 128;

type Page = { texture: WebGLTexture; shelves: Shelves; used: number; filled: number; keys: string[] };
/** Where a picture lies: at (x, y) of a texture. */
export type Spot = { texture: WebGLTexture; x: number; y: number };
type Entry = Spot & { page: Page | null; filled: number; width: number; height: number; changes: number; src: string; used: number };

export class Pictures {
  private entries = new WeakMap<object, Entry>();
  private readonly own = new Set<Entry>();
  private readonly pages: Page[] = [];
  private readonly stamps = new Map<string, Entry>();
  private passing: Page | null = null;
  private wide: Page | null = null;
  private before = new Set<string>();
  private now = new Set<string>();
  private readonly refused = new WeakSet<object>();
  private readonly most: number;
  private frame = 0;
  /** Pictures sent to the card, for measuring. */
  uploads = 0;

  /** `flush` draws what is waiting to be drawn: called before a place that it may use gets another picture. */
  constructor(private readonly gl: WebGL2RenderingContext, private readonly flush: () => void) {
    this.most = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  }

  /** A new frame begins. */
  begin(): void {
    this.frame++;
    [this.before, this.now] = [this.now, this.before];
    this.now.clear();
    this.passing?.shelves.clear();
    this.wide?.shelves.clear();
    if (this.frame % UNUSED) return;
    for (const entry of this.own) if (this.frame - entry.used > UNUSED) { this.gl.deleteTexture(entry.texture); entry.filled = -1; this.own.delete(entry); }
    if (this.wide && this.frame - this.wide.used > UNUSED) { this.gl.deleteTexture(this.wide.texture); this.wide = null; }
  }

  /** Where a picture lies on the card, sent there when it is not yet or has changed. Null when it cannot be. */
  of(source: Source, width: number, height: number): Spot | null {
    const src = source instanceof HTMLImageElement ? source.src : "", changes = src ? 0 : changesOf(source);
    let entry = this.entries.get(source);
    if (entry && (entry.page ? entry.page.filled !== entry.filled : entry.filled < 0)) entry = undefined;
    if (entry && entry.width === width && entry.height === height && entry.changes === changes && entry.src === src) {
      entry.used = this.frame;
      if (entry.page) entry.page.used = this.frame;
      return entry;
    }
    if (this.refused.has(source) || width > this.most || height > this.most) return null;
    if (entry && entry.width === width && entry.height === height) {
      // (what was drawn of it in this frame showed it as it was)
      if (entry.used === this.frame) this.flush();
    } else {
      if (entry && !entry.page) { this.flush(); this.gl.deleteTexture(entry.texture); this.own.delete(entry); }
      entry = this.room(width, height, source);
      this.entries.set(source, entry);
    }
    entry.changes = changes;
    entry.src = src;
    entry.used = this.frame;
    try {
      this.send(entry, source, width, height);
    } catch (error) {
      // (a picture from another server that does not allow it to be read)
      this.refused.add(source);
      this.entries.delete(source);
      console.warn("glworld: a picture could not be sent to the graphics card", error);
      return null;
    }
    return entry;
  }

  /** The place of something painted before under this name. */
  stamp(key: string): Spot | null {
    const entry = this.stamps.get(key);
    if (!entry) return null;
    entry.page!.used = this.frame;
    return entry;
  }

  /** Whether something painted under this name is worth keeping: it was asked for in the frame before as well. */
  worth(key: string): boolean {
    this.now.add(key);
    return this.before.has(key);
  }

  /** Puts something just painted (the top left of `canvas`) on the card, to be kept under its name. */
  keep(key: string, canvas: HTMLCanvasElement, width: number, height: number): Spot {
    const entry = this.room(width, height, null);
    entry.page!.keys.push(key);
    this.stamps.set(key, entry);
    this.send(entry, canvas, width, height);
    return entry;
  }

  /** Puts something painted for this frame alone on the card: the part of `canvas` from (x, y). */
  pass(canvas: HTMLCanvasElement, x: number, y: number, width: number, height: number): Spot {
    const page = width <= PASSING && height <= PASSING
      ? (this.passing ??= this.sheet(PASSING, PASSING))
      : this.wideFor(width, height);
    let at = page.shelves.place(width, height);
    if (!at) {
      this.flush();
      page.shelves.clear();
      at = page.shelves.place(width, height)!;
    }
    page.used = this.frame;
    const spot = { texture: page.texture, ...at };
    this.send(spot, canvas, width, height, x, y);
    return spot;
  }

  private wideFor(width: number, height: number): Page {
    const { wide } = this, had = wide?.shelves;
    if (wide && had!.width >= width && had!.height >= height) return wide;
    if (wide) { this.flush(); this.gl.deleteTexture(wide.texture); }
    return (this.wide = this.sheet(Math.max(PASSING, width, had?.width ?? 0), Math.max(PASSING, height, had?.height ?? 0)));
  }

  private readonly tiles = new WeakMap<object, { texture: WebGLTexture; changes: number }>();

  /** A picture that is laid beside itself without end has a texture of its own that goes on past its edges. */
  tile(source: HTMLCanvasElement): WebGLTexture {
    const { gl } = this, changes = changesOf(source), have = this.tiles.get(source);
    if (have?.changes === changes) return have.texture;
    if (have) { this.flush(); gl.deleteTexture(have.texture); }
    const { width, height } = source, texture = this.texture(width, height, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this.send({ texture, x: 0, y: 0 }, source, width, height);
    this.tiles.set(source, { texture, changes });
    return texture;
  }

  private texture(width: number, height: number, fine: boolean): WebGLTexture {
    const { gl } = this, texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fine ? gl.RGBA16F : gl.RGBA8, width, height);
    // (what is not smoothed is asked for at the middle of its texels: batch.ts)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  private sheet(width: number, height: number): Page {
    return { texture: this.texture(width, height, false), shelves: new Shelves(width, height), used: this.frame, filled: 0, keys: [] };
  }

  /** Room for a picture: on a page, or a texture of its own for a large one or one that holds faint light. */
  private room(width: number, height: number, source: Source | null): Entry {
    const entry = (page: Page | null, texture: WebGLTexture, x: number, y: number): Entry =>
      ({ page, filled: page?.filled ?? 0, texture, x, y, width, height, changes: 0, src: "", used: this.frame });
    const fine = source !== null && holdsFaint(source);
    if (fine || width > ON_PAGE || height > ON_PAGE) {
      const made = entry(null, this.texture(width, height, fine), 0, 0);
      this.own.add(made);
      if (fine) this.fine.add(made.texture);
      return made;
    }
    for (const page of this.pages) {
      const at = page.shelves.place(width, height);
      if (at) { page.used = this.frame; return entry(page, page.texture, at.x, at.y); }
    }
    let page: Page;
    if (this.pages.length < PAGES) this.pages.push((page = this.sheet(PAGE, PAGE)));
    else {
      // the page that was not drawn from for the longest is filled anew
      this.flush();
      page = this.pages.reduce((a, b) => (b.used < a.used ? b : a));
      page.shelves.clear();
      page.filled++;
      for (const key of page.keys) this.stamps.delete(key);
      page.keys = [];
      page.used = this.frame;
    }
    const at = page.shelves.place(width, height)!;
    return entry(page, page.texture, at.x, at.y);
  }

  private readonly fine = new WeakSet<WebGLTexture>();
  private fades: { texture: WebGLTexture; rows: Map<string, number>; next: number } | null = null;

  /** The row with the colors of a fade (batch.ts), painted by `draw` when it is not there yet. */
  fade(key: string, draw: () => HTMLCanvasElement): { texture: WebGLTexture; row: number } {
    const fades = (this.fades ??= { texture: this.texture(FADE, FADES, false), rows: new Map(), next: 0 });
    let row = fades.rows.get(key);
    if (row === undefined) {
      row = fades.next;
      fades.next = (row + 1) % FADES;
      for (const [other, at] of fades.rows) if (at === row) { this.flush(); fades.rows.delete(other); }
      fades.rows.set(key, row);
      this.send({ texture: fades.texture, x: 0, y: row }, draw(), FADE, 1);
    }
    return { texture: fades.texture, row };
  }

  private send(to: Spot, source: Source, width: number, height: number, x = 0, y = 0): void {
    const { gl } = this;
    this.uploads++;
    gl.bindTexture(gl.TEXTURE_2D, to.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (x || y) { gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y); }
    try {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, to.x, to.y, width, height, gl.RGBA, this.fine.has(to.texture) ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, source as TexImageSource);
    } finally {
      if (x || y) { gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); }
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
  }
}

/** Whether a canvas keeps 16 bits a channel (smoothcanvas.ts). */
function holdsFaint(source: Source): boolean {
  if (!(source instanceof HTMLCanvasElement)) return false;
  const settings = source.getContext("2d")?.getContextAttributes?.() as { colorType?: string } | undefined;
  return settings?.colorType === "float16";
}

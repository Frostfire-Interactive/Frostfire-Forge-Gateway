// The grid of the item preview: a picture for each animation, all played by one loop. The layers are built, advanced, ordered
// and drawn by the game's own code (layeredAnimation.ts, layercanvas.ts); this only keeps the clock and the canvases.
import { artNote, extentOf, frameWords, layerOf, nextFrameAt, stepBack, type ArtNote, type Box, type PieceArt, type PreviewCell, type SpriteUrl } from "./itempreviewmodel.js";
import { drawLayers } from "./layercanvas.js";
import { getVisibleLayersSorted, initializeLayeredAnimation, updateLayeredAnimation, withCompanions, wornExtras } from "./layeredAnimation.js";
import { el, icon, tag } from "./toolkit.js";

/** What the character wears and rides. Only sheets that can be drawn are in it; the others are in `pieces` with the reason. */
export interface Look {
  body: any;
  head: any;
  /** The worn sheets, by the field of a player's look. */
  worn: Record<string, SpriteUrl>;
  pieces: Array<PieceArt & { sheetSlot: string }>;
  mount: { sprite: SpriteUrl | null; art: PieceArt | null };
}

/** The cell shown large: its canvas, the room there is for it, and who is told which frame it is on. */
export interface LargeView { id: string; canvas: HTMLCanvasElement; width: number; height: number; onFrame(text: string): void }

interface Tile {
  cell: PreviewCell;
  root: HTMLButtonElement;
  canvas: HTMLCanvasElement;
  notesEl: HTMLElement;
  notes: ArtNote[];
  anim: LayeredAnimation | null;
  /** The time on its layers' clock. */
  clock: number;
  /** The frames it was last drawn with. */
  drawn: string;
  visible: boolean;
}

/** The longest stretch (ms) played at once: after a pause the animations go on from where they were. */
const LONGEST_TICK = 100;
/** The room left around the pictures, in the art's pixels. */
const MARGIN = 3;

const layersOf = (anim: LayeredAnimation): AnimationLayer[] => withCompanions(Object.values(anim.layers));

/** The part of each frame's picture that is not empty, looked at once. */
const boxes = new WeakMap<HTMLImageElement, Box | null>();
let reader: CanvasRenderingContext2D | null = null;
function boxOf({ imageElement, width, height }: AnimationFrame): Box | null {
  const known = boxes.get(imageElement);
  if (known !== undefined) return known;
  reader ??= el("canvas").getContext("2d", { willReadFrequently: true })!;
  reader.canvas.width = width;
  reader.canvas.height = height;
  reader.drawImage(imageElement, 0, 0);
  const { data } = reader.getImageData(0, 0, width, height);
  let box: Box | null = null;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] === 0) continue;
    box ??= { left: x, top: y, right: x + 1, bottom: y + 1 };
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x + 1);
    box.bottom = y + 1;
  }
  boxes.set(imageElement, box);
  return box;
}

export class PreviewStage {
  readonly root = el("div", "ip-grid");
  playing = true;
  speed = 1;

  private tiles: Tile[] = [];
  private look: Look | null = null;
  private zoom = 1;
  /** How far the pictures reach from the point the characters are drawn at. */
  private extent: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  private large: LargeView | null = null;
  /** Counts the builds: only the latest one is shown. */
  private built = 0;
  private frameId: number | null = null;
  private last = 0;
  private watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const tile = this.tiles.find((t) => t.root === entry.target);
      if (tile) tile.visible = entry.isIntersecting;
    }
    this.wake();
  });

  constructor(private opts: { onOpen(cell: PreviewCell): void; onBuilt(): void }) {
    document.addEventListener("visibilitychange", () => this.wake());
  }

  // --------------------------------------------------------------- contents

  setCells(cells: readonly PreviewCell[]): void {
    this.watcher.disconnect();
    this.tiles = cells.map((cell) => this.tileFor(cell));
    this.root.replaceChildren(...this.tiles.map((tile) => tile.root));
    for (const tile of this.tiles) this.watcher.observe(tile.root);
    void this.build();
  }

  setLook(look: Look): void {
    this.look = look;
    void this.build();
  }

  setZoom(zoom: number): void {
    this.zoom = zoom;
    this.layout();
  }

  /** What was found in each cell, for a summary. */
  get notes(): ArtNote[][] {
    return this.tiles.map((tile) => tile.notes);
  }

  notesOf(id: string): ArtNote[] {
    return this.tiles.find((tile) => tile.cell.id === id)?.notes ?? [];
  }

  /** Shows a cell on a canvas of its own as well, as large as whole pixels allow. Null ends it. */
  setLarge(large: LargeView | null): void {
    this.large = large;
    this.layout();
  }

  private tileFor(cell: PreviewCell): Tile {
    const root = el("button", "tl-subcard ip-cell");
    root.type = "button";
    root.setAttribute("aria-label", `Show ${cell.label} larger`);
    const head = el("span", "tl-subcard-head");
    head.appendChild(el("span", "tl-subcard-title", cell.label));
    const box = el("span", "tl-animation"), canvas = el("canvas");
    box.appendChild(canvas);
    const notesEl = el("span", "ip-notes");
    root.append(head, box, notesEl);
    root.addEventListener("click", () => this.opts.onOpen(cell));
    return { cell, root, canvas, notesEl, notes: [], anim: null, clock: 0, drawn: "", visible: false };
  }

  // --------------------------------------------------------------- building

  /** Builds every cell with the look as it is now, and shows them together so they start at the same moment. */
  private async build(): Promise<void> {
    const look = this.look, tiles = this.tiles, turn = ++this.built;
    if (!look || !tiles.length) return;
    this.root.setAttribute("aria-busy", "true");
    const made = await Promise.all(tiles.map((tile) => this.animationFor(tile.cell, look).catch((error) => {
      console.error(`The preview of ${tile.cell.label} could not be built:`, error);
      return null;
    })));
    if (turn !== this.built) return;
    const now = performance.now();
    tiles.forEach((tile, i) => {
      // Stopped on a frame, it stays on it: changed art is compared frame by frame.
      const before = !this.playing && tile.anim ? layersOf(tile.anim) : [], began = tile.clock;
      tile.anim = made[i]!;
      tile.clock = now;
      if (tile.anim) for (const layer of layersOf(tile.anim)) {
        const alike = before.filter((old) => old.frames.length === layer.frames.length), old = alike.find((one) => one.type === layer.type) ?? alike[0];
        layer.currentFrame = old?.currentFrame ?? 0;
        layer.lastFrameTime = old ? now - (began - old.lastFrameTime) : now;
      }
      this.note(tile, look);
    });
    this.root.removeAttribute("aria-busy");
    this.layout();
    this.opts.onBuilt();
    this.wake();
  }

  private animationFor(cell: PreviewCell, look: Look): Promise<LayeredAnimation> {
    const { worn } = look, { animation, direction } = cell;
    const mount = animation.mounted ? look.mount.sprite : null;
    // With nothing to sit on, the rider's own sheet is asked for sitting.
    const play = animation.mounted && !mount ? animation.name : animation.play;
    const sheet = (field: string): any => worn[field] ?? null;
    return initializeLayeredAnimation(
      mount as any, look.body, look.head, sheet("armorHelmetSprite"), sheet("armorShoulderguardsSprite"), sheet("armorNeckSprite"),
      sheet("armorHandsSprite"), sheet("armorChestSprite"), sheet("armorFeetSprite"), sheet("armorLegsSprite"), sheet("armorWeaponSprite"),
      `${play}_${direction}`, wornExtras(worn),
    );
  }

  private note(tile: Tile, look: Look): void {
    const drawnBy = (layer: AnimationLayer | null | undefined) => (layer ? { frames: layer.frames.length, empty: layer.frames.filter((frame) => !boxOf(frame)).length } : null);
    const notes = look.pieces.map((piece) => artNote(piece, tile.cell, drawnBy(layerOf(tile.anim?.layers, piece.sheetSlot))));
    if (!tile.anim) notes.push({ level: "problem", text: "This animation could not be built" });
    // The mount is asked to stand or walk under its rider.
    if (tile.cell.animation.mounted && look.mount.art) {
      const { play } = tile.cell.animation;
      notes.push(artNote(look.mount.art, { ...tile.cell, animation: { ...tile.cell.animation, name: play } }, drawnBy(tile.anim?.layers.mount)));
    }
    tile.notes = notes.filter((entry) => entry !== null);
    const wrong = tile.notes.some((entry) => entry.level === "problem");
    tile.root.classList.toggle("has-error", wrong);
    tile.notesEl.replaceChildren(...noteLines(tile.notes));
    tile.root.querySelector(".tl-tag")?.remove();
    if (wrong) tile.root.firstElementChild!.appendChild(tag("Broken art", "danger", "alert"));
  }

  // ---------------------------------------------------------------- drawing

  /** Sizes every canvas alike, so the characters stand at the same height in all of them. */
  private layout(): void {
    const frames = this.tiles.flatMap((tile) => (tile.anim ? layersOf(tile.anim).flatMap((layer) => layer.frames) : []));
    const far = extentOf(frames.map((frame) => ({ width: frame.width, height: frame.height, offset: frame.offset, box: boxOf(frame) })));
    this.extent = { left: far.left + MARGIN, top: far.top + MARGIN, right: far.right + MARGIN, bottom: far.bottom + MARGIN };
    const width = this.extent.left + this.extent.right, height = this.extent.top + this.extent.bottom;
    // The canvas has one pixel for each of the art's, and is shown enlarged without smoothing.
    const size = (canvas: HTMLCanvasElement, zoom: number) => {
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${width * zoom}px`;
      canvas.style.height = `${height * zoom}px`;
    };
    for (const tile of this.tiles) {
      size(tile.canvas, this.zoom);
      tile.drawn = "";
    }
    this.root.style.setProperty("--ip-cell", `${width * this.zoom + 26}px`);
    if (this.large) size(this.large.canvas, Math.max(1, Math.floor(Math.min(this.large.width / width, this.large.height / height))));
    this.draw();
  }

  private isShown(tile: Tile): boolean {
    return tile.visible || tile.cell.id === this.large?.id;
  }

  /** Draws the cells in view whose picture has changed. */
  private draw(): void {
    for (const tile of this.tiles) {
      if (!tile.anim || !this.isShown(tile)) continue;
      const frames = layersOf(tile.anim).map((layer) => layer.currentFrame).join();
      if (frames === tile.drawn) continue;
      tile.drawn = frames;
      const layers = getVisibleLayersSorted(tile.anim);
      for (const canvas of tile.cell.id === this.large?.id ? [tile.canvas, this.large.canvas] : [tile.canvas]) {
        const ctx = canvas.getContext("2d")!;
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawLayers(ctx, layers, Math.round(this.extent.left), Math.round(this.extent.top));
      }
      if (tile.cell.id === this.large?.id) this.large.onFrame(frameWords(tile.anim.layers));
    }
  }

  // --------------------------------------------------------------- the clock

  setPlaying(on: boolean): void {
    this.playing = on;
    this.wake();
  }

  /** Every cell to its own next picture, or back to the one before. Stops the playing. */
  step(forward: boolean): void {
    this.setPlaying(false);
    for (const tile of this.tiles) {
      if (!tile.anim) continue;
      const layers = layersOf(tile.anim);
      const at = forward ? nextFrameAt(layers) : stepBack(layers);
      if (at === null) continue;
      tile.clock = at;
      if (forward) updateLayeredAnimation(tile.anim, 0, at);
    }
    this.draw();
  }

  /** Runs the loop while there is something to play in view; it ends by itself. */
  private wake(): void {
    this.draw();
    if (this.frameId !== null || !this.mayRun()) return;
    this.last = performance.now();
    this.frameId = requestAnimationFrame((now) => this.tick(now));
  }

  private mayRun(): boolean {
    return this.playing && !document.hidden && this.tiles.some((tile) => tile.anim && this.isShown(tile));
  }

  private tick(now: number): void {
    this.frameId = null;
    if (!this.mayRun()) return;
    const passed = Math.max(0, Math.min(LONGEST_TICK, now - this.last)) * this.speed;
    this.last = now;
    for (const tile of this.tiles) {
      if (!tile.anim || !this.isShown(tile)) continue;
      tile.clock += passed;
      updateLayeredAnimation(tile.anim, passed / 1000, tile.clock);
    }
    this.draw();
    this.frameId = requestAnimationFrame((next) => this.tick(next));
  }
}

/** The notes of a cell, one to a line. */
export function noteLines(notes: readonly ArtNote[]): HTMLElement[] {
  return notes.map((entry) => {
    const line = el("span", `ip-note ip-note-${entry.level}`);
    line.append(icon(entry.level === "problem" ? "alert" : "info", 13), el("span", "", entry.text));
    return line;
  });
}

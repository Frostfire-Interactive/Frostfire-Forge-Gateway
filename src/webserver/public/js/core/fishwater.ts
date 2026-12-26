/** Cells across a field, their width (px), and how much flatter than wide the water is seen. */
const GRID = 240, CELL = 1.5, SQUASH = 0.6;
/** Steps of the simulation each second: with one cell a step, waves travel CELL * SIM_HZ px/s. */
const SIM_HZ = 40;
/** How much of its height a wave keeps each step, and the least kept at the field's edge (over EDGE cells). */
const DAMP = 0.978, EDGE_DAMP = 0.86, EDGE = 14;
const FADE = 36;
const LIGHT_X = -0.55, LIGHT_Y = -0.83, GAIN = 15, LIT_MAX = 95, SHADE = 0.45, SHADE_MAX = 40;
/** A field with less movement than this for QUIET_S is let go (when nothing keeps it). */
const QUIET = 0.5, QUIET_S = 2;
/** Steps a field may be behind before it is moved on whatever else is. */
const LATE = 1.6;
/** At most this many fields at once: the oldest goes first. */
const FIELDS_MAX = 6;
/** A wave lower than this is gone: far too low to be seen. */
const STILL = 3e-3;

const WIDTH = GRID * CELL, HEIGHT = GRID * CELL * SQUASH;

/** How much a wave keeps each step and how plainly it is seen, for each cell: the same in every field. */
const KEEP = new Float32Array(GRID * GRID), SEEN = new Float32Array(GRID * GRID);
for (let j = 0, k = 0; j < GRID; j++) {
  for (let i = 0; i < GRID; i++, k++) {
    const fromEdge = Math.min(i, j, GRID - 1 - i, GRID - 1 - j);
    KEEP[k] = fromEdge >= EDGE ? DAMP : DAMP * (EDGE_DAMP + (1 - EDGE_DAMP) * (fromEdge / EDGE));
    const f = Math.min(1, fromEdge / FADE);
    SEEN[k] = f * f * (3 - 2 * f);
  }
}

/** Cells in each row, from `first` to `last`, both of them; none while last < first. */
class Rows {
  readonly first = new Int16Array(GRID);
  readonly last = new Int16Array(GRID);
  constructor() { this.clear(); }
  clear(): void { this.first.fill(GRID); this.last.fill(-1); }
  add(row: number, first: number, last: number): void {
    if (first < this.first[row]!) this.first[row] = first;
    if (last > this.last[row]!) this.last[row] = last;
  }
}

/** The color of water lit by its slope, by how strongly (0 to 255), as a px of four bytes in one: toward the light and away. */
const BRIGHT = (255 << 16) | (245 << 8) | 236, DARK = (32 << 16) | (18 << 8) | 6;

class WaterField {
  x0 = 0;
  y0 = 0;
  private cur = new Float32Array(GRID * GRID);
  private prev = new Float32Array(GRID * GRID);
  private wall = new Uint8Array(GRID * GRID);
  /** Where the water is not level, now and a step ago: only there is anything worked out. */
  private moving = new Rows();
  private moved = new Rows();
  /** Where the picture shows anything, and whether the water moved on since it was painted. */
  private painted = new Rows();
  private stale = false;
  private canvas = document.createElement("canvas");
  private image: ImageData;
  private pixels: Uint32Array;
  /** How much moved on the last step, and how long it has been quiet (s). */
  energy = 0;
  quiet = 0;
  /** s of simulation not yet stepped. */
  private owed = 0;

  constructor() {
    this.canvas.width = GRID;
    this.canvas.height = GRID;
    this.image = this.canvas.getContext("2d")!.createImageData(GRID, GRID);
    this.pixels = new Uint32Array(this.image.data.buffer);
  }

  /** Lays the field, level, round a point of the world. */
  lay(cx: number, cy: number, isWater: (x: number, y: number) => boolean): this {
    this.x0 = Math.round(cx - WIDTH / 2);
    this.y0 = Math.round(cy - HEIGHT / 2);
    for (let j = 0, k = 0; j < GRID; j++) {
      const y = this.y0 + (j + 0.5) * CELL * SQUASH;
      for (let i = 0; i < GRID; i++, k++) this.wall[k] = isWater(this.x0 + (i + 0.5) * CELL, y) ? 0 : 1;
    }
    this.cur.fill(0);
    this.prev.fill(0);
    this.moving.clear();
    this.moved.clear();
    this.stale = false;
    this.energy = this.quiet = this.owed = 0;
    this.pixels.fill(0);
    for (let j = 0; j < GRID; j++) this.painted.add(j, 0, GRID - 1);
    return this;
  }

  /** Whether a world point is inside this field, away from its faded edge (where a touch would be seen faint). */
  holds(x: number, y: number): boolean {
    const i = (x - this.x0) / CELL, j = (y - this.y0) / (CELL * SQUASH);
    return i >= FADE && j >= FADE && i < GRID - FADE && j < GRID - FADE;
  }

  /** Push the water down (`amount` > 0: something falls in) or up, over a round patch `radius` cells wide. */
  poke(x: number, y: number, amount: number, radius: number): void {
    const ci = (x - this.x0) / CELL, cj = (y - this.y0) / (CELL * SQUASH);
    const reach = Math.ceil(radius * 2), left = Math.max(1, Math.floor(ci) - reach), right = Math.min(GRID - 2, Math.ceil(ci) + reach);
    for (let j = Math.max(1, Math.floor(cj) - reach); j <= Math.min(GRID - 2, Math.ceil(cj) + reach); j++) {
      for (let i = left; i <= right; i++) {
        const k = j * GRID + i;
        if (this.wall[k]) continue;
        const d2 = ((i - ci) ** 2 + (j - cj) ** 2) / (radius * radius);
        this.cur[k] -= amount * Math.exp(-d2);
      }
      this.moving.add(j, left, right);
    }
    this.quiet = 0;
  }

  /** `dt` s went by. */
  wait(dt: number): void {
    this.owed = Math.min(this.owed + dt, 4 / SIM_HZ);
    this.quiet = this.energy < QUIET ? this.quiet + dt : 0;
  }

  /** How many steps the water is behind. */
  get behind(): number {
    return this.owed * SIM_HZ;
  }

  /** Runs the simulation on, in whole steps. */
  advance(): void {
    while (this.owed >= 1 / SIM_HZ) {
      this.owed -= 1 / SIM_HZ;
      this.step();
    }
  }

  /** One step of the wave equation: each cell moves toward the mean of its four neighbours, and keeps its speed. */
  private step(): void {
    const c = this.cur, p = this.prev, wall = this.wall, moving = this.moving, next = this.moved, { first, last } = moving;
    let energy = 0;
    // (each row's cells are read before they are written over with where the water moves now)
    for (let j = 1; j < GRID - 1; j++) {
      const from = Math.max(1, Math.min(first[j]! - 1, first[j - 1]!, first[j + 1]!, next.first[j]!));
      const to = Math.min(GRID - 2, Math.max(last[j]! + 1, last[j - 1]!, last[j + 1]!, next.last[j]!));
      let left = GRID, right = -1;
      for (let k = j * GRID + from, end = j * GRID + to; k <= end; k++) {
        if (wall[k]) continue;
        const h = ((c[k - 1]! + c[k + 1]! + c[k - GRID]! + c[k + GRID]!) * 0.5 - p[k]!) * KEEP[k]!, high = h < 0 ? -h : h;
        // (left to fade for good, a wave would never be level, and numbers that small are very slow to work with)
        if (high < STILL) {
          p[k] = 0;
          continue;
        }
        p[k] = h;
        energy += high;
        if (right < 0) left = k;
        right = k;
      }
      next.first[j] = right < 0 ? GRID : left - j * GRID;
      next.last[j] = right < 0 ? -1 : right - j * GRID;
    }
    // the new heights were written over the old ones: swap
    this.prev = c;
    this.cur = p;
    this.moved = moving;
    this.moving = next;
    this.energy = energy;
    this.stale = true;
  }

  /** Paints the surface, lit by its slopes, where it moves and where it was painted before. */
  private paint(): void {
    const c = this.cur, wall = this.wall, px = this.pixels, { first, last } = this.moving, painted = this.painted;
    this.stale = false;
    let top = GRID, bottom = -1, left = GRID, right = -1;
    for (let j = 1; j < GRID - 1; j++) {
      // (a slope reaches a cell further than the wave)
      const a = Math.max(1, Math.min(first[j]! - 1, first[j - 1]!, first[j + 1]!)), b = Math.min(GRID - 2, Math.max(last[j]! + 1, last[j - 1]!, last[j + 1]!));
      const any = Math.max(last[j]!, last[j - 1]!, last[j + 1]!) >= 0;
      const from = any ? Math.min(a, painted.first[j]!) : painted.first[j]!, to = any ? Math.max(b, painted.last[j]!) : painted.last[j]!;
      painted.first[j] = any ? a : GRID;
      painted.last[j] = any ? b : -1;
      if (to < from) continue;
      if (j < top) top = j;
      bottom = j;
      if (from < left) left = from;
      if (to > right) right = to;
      for (let k = j * GRID + from, end = j * GRID + to; k <= end; k++) {
        if (wall[k]) continue;
        // the slope across and down, and how much of it faces the light
        const lit = -((c[k + 1]! - c[k - 1]!) * LIGHT_X + (c[k + GRID]! - c[k - GRID]!) * LIGHT_Y) * GAIN;
        px[k] = lit >= 0
          ? (((lit > LIT_MAX ? LIT_MAX : lit) * SEEN[k]! + 0.5) << 24) | BRIGHT
          : (((lit * -SHADE > SHADE_MAX ? SHADE_MAX : lit * -SHADE) * SEEN[k]! + 0.5) << 24) | DARK;
      }
    }
    if (bottom >= 0) this.canvas.getContext("2d")!.putImageData(this.image, 0, 0, left, top, right - left + 1, bottom - top + 1);
  }

  /** Draw the surface onto `ctx` (world space). It is painted anew only when the water moved on: less often than the screen is. */
  draw(ctx: CanvasRenderingContext2D): void {
    if (this.stale) this.paint();
    ctx.save();
    // smoothed: the cells are larger than the screen's pixels, and water has no edges between them
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.canvas, this.x0, this.y0, WIDTH, HEIGHT);
    ctx.restore();
  }
}

const fields: WaterField[] = [];
/** Fields let go, to be laid elsewhere: whoever walks through water needs another every few steps. */
const spare: WaterField[] = [];

/** Something touches the water at a point (WaterField.poke). `waterNow` gives what says whether a point is on water. */
export function pokeWater(x: number, y: number, amount: number, radius: number, waterNow: () => (x: number, y: number) => boolean): void {
  let field = fields.find((f) => f.holds(x, y));
  if (!field) {
    const isWater = waterNow();
    if (!isWater(x, y)) return;
    if (fields.length >= FIELDS_MAX) spare.push(fields.shift()!);
    field = (spare.pop() ?? new WaterField()).lay(x, y, isWater);
    fields.push(field);
  }
  field.poke(x, y, amount, radius);
}

export function stepAndDrawWater(ctx: CanvasRenderingContext2D, dt: number, busy: (field: { holds(x: number, y: number): boolean }) => boolean): void {
  for (let n = fields.length - 1; n >= 0; n--) {
    fields[n]!.wait(dt);
    if (fields[n]!.quiet > QUIET_S && !busy(fields[n]!)) spare.push(...fields.splice(n, 1));
  }
  // The one furthest behind is moved on, and others only if they are late: not all of them in one frame, which would be a long
  // one, and none in the next.
  const first = fields.reduce((most, field) => Math.max(most, field.behind), 0);
  let moved = false;
  for (const field of fields) {
    if (field.behind >= LATE || (!moved && field.behind === first)) {
      field.advance();
      moved = true;
    }
  }
  for (let n = fields.length - 1; n >= 0; n--) if (fields[n]!.energy > QUIET * 0.5) fields[n]!.draw(ctx);
}

/** Every field let go (a new map). */
export function clearWater(): void {
  spare.push(...fields.splice(0));
}

/** Whether any water is still being simulated (and so drawn). */
export function waterActive(): boolean {
  return fields.length > 0;
}

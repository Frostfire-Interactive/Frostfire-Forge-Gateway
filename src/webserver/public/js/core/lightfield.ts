/** The light that everything shining throws on the ground, worked out together for a grid over what is in view. No page needed.
 *
 *  Lights do not add up, or a torch would look brighter for another beside it. Nor does the brightest simply win: where two
 *  reach alike that leaves a crease, seen as a dark line between them. They merge: each counts by the cube of its
 *  strength, so close to a light it is that light's alone, and between two it is a little more than either, without an edge. */

/** Pixels of the world to a cell of the grid: the light is smooth, and drawn enlarged. */
export const CELL = 10;

/** How a light falls off by the square of how far out it is (0 at its middle, 1 at its edge): rounded at the middle, and
 *  gone at the edge without a rim. `steep` pulls it in. */
export const fallOff = (outSquared: number, steep: number): number => (outSquared >= 1 ? 0 : (1 - outSquared) * (1 - outSquared) / (1 + steep * outSquared));

/** One kind of light over the view: `add` each, then read `pixels` (black where there is none). */
export class LightField {
  x = 0;
  y = 0;
  width = 0;
  height = 0;
  pixels = new Uint8ClampedArray(0);
  private sum = new Float32Array(0);
  private red = new Float32Array(0);
  private green = new Float32Array(0);
  private blue = new Float32Array(0);

  /** Starts a frame for a part of the world, in pixels. Its cells keep their place in the world, so the light does not swim
   *  as the view moves. */
  start(left: number, top: number, right: number, bottom: number): void {
    this.x = Math.floor(left / CELL) - 1;
    this.y = Math.floor(top / CELL) - 1;
    this.width = Math.ceil(right / CELL) + 2 - this.x;
    this.height = Math.ceil(bottom / CELL) + 2 - this.y;
    const cells = this.width * this.height;
    if (this.sum.length !== cells) {
      this.sum = new Float32Array(cells); this.red = new Float32Array(cells); this.green = new Float32Array(cells); this.blue = new Float32Array(cells);
      this.pixels = new Uint8ClampedArray(cells * 4);
    } else {
      this.sum.fill(0); this.red.fill(0); this.green.fill(0); this.blue.fill(0);
    }
  }

  /** Whether a part of the world, in pixels, lies in the grid as it was last started. */
  covers(left: number, top: number, right: number, bottom: number): boolean {
    return left >= this.x * CELL && top >= this.y * CELL && right <= (this.x + this.width) * CELL && bottom <= (this.y + this.height) * CELL;
  }

  /** A light at (x, y) of the world: `strength` 0 to 1 at its middle, its color in 0 to 255. */
  add(x: number, y: number, radius: number, strength: number, color: readonly [number, number, number], steep: number): void {
    if (!(radius > 0 && strength > 0)) return;
    const x0 = Math.max(0, Math.ceil((x - radius) / CELL - 0.5) - this.x), x1 = Math.min(this.width - 1, Math.floor((x + radius) / CELL - 0.5) - this.x);
    const y0 = Math.max(0, Math.ceil((y - radius) / CELL - 0.5) - this.y), y1 = Math.min(this.height - 1, Math.floor((y + radius) / CELL - 0.5) - this.y);
    const [r, g, b] = color, scale = 1 / (radius * radius), { sum, red, green, blue, width } = this;
    for (let row = y0; row <= y1; row++) {
      const dy = (row + this.y + 0.5) * CELL - y, across = dy * dy, start = row * width;
      for (let column = x0; column <= x1; column++) {
        const dx = (column + this.x + 0.5) * CELL - x, out = (dx * dx + across) * scale;
        if (out >= 1) continue;
        // (fallOff, written out: this runs a hundred thousand times)
        const left = 1 - out, light = strength * left * left / (1 + steep * out), counts = light * light * light, i = start + column;
        sum[i]! += counts;
        red[i]! += counts * r;
        green[i]! += counts * g;
        blue[i]! += counts * b;
      }
    }
  }

  /** Works out `pixels`. */
  finish(): void {
    const { pixels: out, sum, red, green, blue } = this;
    for (let i = 0, at = 0; i < sum.length; i++, at += 4) {
      const all = sum[i]!;
      // (too faint to show)
      if (all > 1e-9) {
        const share = Math.min(1, Math.cbrt(all)) / all;
        out[at] = red[i]! * share;
        out[at + 1] = green[i]! * share;
        out[at + 2] = blue[i]! * share;
      } else out[at] = out[at + 1] = out[at + 2] = 0;
      out[at + 3] = 255;
    }
  }
}

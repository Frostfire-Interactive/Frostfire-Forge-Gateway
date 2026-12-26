// Where things go: the numbers of the 2D canvas, worked out without one.

/** A transform as the canvas has it: x' = a x + c y + e, y' = b x + d y + f. */
export type Matrix = { a: number; b: number; c: number; d: number; e: number; f: number };

export const times = (m: Matrix, n: Matrix): Matrix => ({
  a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b,
  c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d,
  e: m.a * n.e + m.c * n.f + m.e, f: m.b * n.e + m.d * n.f + m.f,
});

/** The part of a picture that is drawn, and where to. */
export type Placed = { sx: number; sy: number; sw: number; sh: number; x: number; y: number; w: number; h: number };

/** What drawImage takes after the picture, for one of this size. Null when nothing is to be drawn. */
export function placed(at: readonly number[], width: number, height: number): Placed | null {
  let sx = 0, sy = 0, sw = width, sh = height, x: number, y: number, w: number, h: number;
  if (at.length >= 8) [sx, sy, sw, sh, x, y, w, h] = at as [number, number, number, number, number, number, number, number];
  else [x, y, w = width, h = height] = at as [number, number, number?, number?];
  if (![sx, sy, sw, sh, x, y, w, h].every(Number.isFinite)) return null;
  // (a size below zero reaches the other way, and mirrors nothing)
  if (sw < 0) { sx += sw; sw = -sw; }
  if (sh < 0) { sy += sh; sh = -sh; }
  if (w < 0) { x += w; w = -w; }
  if (h < 0) { y += h; h = -h; }
  if (!sw || !sh || !w || !h) return null;
  // what is asked for past the picture is left out, there and where it would go
  const left = Math.max(0, sx), top = Math.max(0, sy), right = Math.min(width, sx + sw), bottom = Math.min(height, sy + sh);
  if (right <= left || bottom <= top) return null;
  if (left !== sx || right !== sx + sw) { const k = w / sw; x += (left - sx) * k; w = (right - left) * k; sx = left; sw = right - left; }
  if (top !== sy || bottom !== sy + sh) { const k = h / sh; y += (top - sy) * k; h = (bottom - top) * k; sy = top; sh = bottom - top; }
  return { sx, sy, sw, sh, x, y, w, h };
}

/** A rect on the screen, in its pixels. */
export type Box = { left: number; top: number; right: number; bottom: number };

export const nothing = (): Box => ({ left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });

export function reach(box: Box, m: Matrix, x: number, y: number): void {
  const at = m.a * x + m.c * y + m.e, down = m.b * x + m.d * y + m.f;
  if (at < box.left) box.left = at;
  if (at > box.right) box.right = at;
  if (down < box.top) box.top = down;
  if (down > box.bottom) box.bottom = down;
}

export function reachRect(box: Box, m: Matrix, x: number, y: number, w: number, h: number): void {
  reach(box, m, x, y);
  reach(box, m, x + w, y);
  reach(box, m, x, y + h);
  reach(box, m, x + w, y + h);
}

/** How many pixels of the screen one of the world is, where it is most. */
export const scaleOf = (m: Matrix): number => Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));

/** Puts pictures side by side on a page, in rows as high as the highest of each. */
export class Shelves {
  private x = 0;
  private y = 0;
  private row = 0;

  constructor(readonly width: number, readonly height: number) {}

  /** Where one of this size goes, or null when the page is full. */
  place(width: number, height: number): { x: number; y: number } | null {
    if (width > this.width || height > this.height) return null;
    let { x, y, row } = this;
    if (x + width > this.width) { x = 0; y += row; row = 0; }
    if (y + height > this.height) return null;
    this.x = x + width;
    this.y = y;
    this.row = Math.max(row, height);
    return { x, y };
  }

  clear(): void { this.x = this.y = this.row = 0; }
}

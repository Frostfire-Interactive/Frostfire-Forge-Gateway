// Soft edges and lighter colors on a 2D canvas, without its `filter`: Safari has none and draws everything sharp and as it
// is, without an error. Only a full-color picture is blurred by the filter where there is one, as that is the fastest.

/**
 * Paints what `draw` does on `g` in one color, blurred by `blur` px of the canvas, whatever the transform. Of what `draw`
 * paints it counts where, and how see-through. It may not set the transform anew, only change it.
 *
 * What fades from one color to another goes on a canvas first, and that is drawn: Chrome blurs only the outline of a fade.
 *
 * It is a shadow without what casts it: that is painted far off beside the canvas. A shadow's blur is twice as many px as
 * a filter's for the same softness.
 */
export function paintSoft(g: CanvasRenderingContext2D, blur: number, color: string, draw: (g: CanvasRenderingContext2D) => void): void {
  const away = 4 * (g.canvas.width + g.canvas.height), { a, b, c, d, e, f } = g.getTransform();
  g.save();
  g.setTransform(a, b, c, d, e - away, f);
  g.shadowColor = color;
  g.shadowBlur = blur * 2;
  g.shadowOffsetX = away;
  g.shadowOffsetY = 0;
  g.fillStyle = g.strokeStyle = "#000";
  draw(g);
  g.restore();
}

/**
 * Blurs a picture's pixels by `blur` px, as a canvas' blur filter does. Nothing lies past the edges of the picture.
 */
export function blurPixels(d: Uint8ClampedArray, width: number, height: number, blur: number): void {
  if (!(blur > 0)) return;
  const reach = Math.ceil(blur * 3), weights = new Float32Array(reach * 2 + 1);
  let sum = 0;
  for (let i = -reach; i <= reach; i++) sum += weights[i + reach] = Math.exp(-(i * i) / (2 * blur * blur));
  for (let i = 0; i < weights.length; i++) weights[i]! /= sum;
  // (colors count by how much of them is there)
  const from = new Float32Array(d.length), half = new Float32Array(d.length);
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]!, share = a / 255;
    from[i] = d[i]! * share; from[i + 1] = d[i + 1]! * share; from[i + 2] = d[i + 2]! * share; from[i + 3] = a;
  }
  // `long` places `step` apart in each line, along the lines that begin `next` apart
  const along = (src: Float32Array, out: Float32Array, long: number, step: number, lines: number, next: number) => {
    for (let l = 0; l < lines; l++) for (let p = 0; p < long; p++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = Math.max(-reach, -p), last = Math.min(reach, long - 1 - p); k <= last; k++) {
        const w = weights[k + reach]!, i = l * next + (p + k) * step;
        r += src[i]! * w; g += src[i + 1]! * w; b += src[i + 2]! * w; a += src[i + 3]! * w;
      }
      const o = l * next + p * step;
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = a;
    }
  };
  along(from, half, width, 4, height, width * 4);
  along(half, from, height, width * 4, width, 4);
  for (let i = 0; i < d.length; i += 4) {
    const a = from[i + 3]!, back = a > 0 ? 255 / a : 0;
    d[i] = from[i]! * back; d[i + 1] = from[i + 1]! * back; d[i + 2] = from[i + 2]! * back; d[i + 3] = a;
  }
}

/** Draws a picture on an empty canvas of its own, blurred by `blur` px, and gives the pixels. */
export function softPicture(g: CanvasRenderingContext2D, picture: CanvasImageSource, x: number, y: number, w: number, h: number, blur: number): Uint8ClampedArray {
  const { width, height } = g.canvas, able = "filter" in g;
  if (able) g.filter = `blur(${blur}px)`;
  g.drawImage(picture, x, y, w, h);
  if (able) g.filter = "none";
  const { data } = g.getImageData(0, 0, width, height);
  if (!able) blurPixels(data, width, height, blur);
  return data;
}

/** Makes pixels `bright` times as bright, and their colors `rich` times as strong first, as CSS's saturate() and brightness() do. */
export function lightenPixels(d: Uint8ClampedArray, rich: number, bright: number): void {
  for (let i = 0; i < d.length; i += 4) {
    const grey = 0.213 * d[i]! + 0.715 * d[i + 1]! + 0.072 * d[i + 2]!;
    for (let c = i; c < i + 3; c++) d[c] = Math.min(255, Math.max(0, grey + (d[c]! - grey) * rich)) * bright;
  }
}

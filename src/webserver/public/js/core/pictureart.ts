// Where the drawn pixels of a picture are. A sheet's frames are looked at as they are cut (spritesheetParser.ts), from pixels
// that are at hand then: asking the graphics card for them while the world is drawn stops it until the answer is there.

/** The drawn pixels of a picture, in px of it. */
export interface Art { left: number; right: number; top: number; feet: number }

const arts = new WeakMap<object, Art | null>();
let reader: CanvasRenderingContext2D | null = null;

/** Where the drawn pixels are; null when there are none. */
export function artIn(data: Uint8ClampedArray, width: number, height: number): Art | null {
  let left = width, right = 0, top = -1, feet = 0;
  for (let y = 0, i = 3; y < height; y++) for (let x = 0; x < width; x++, i += 4) if (data[i]! > 100) {
    if (top < 0) top = y;
    feet = y + 1;
    if (x < left) left = x;
    if (x >= right) right = x + 1;
  }
  return top < 0 ? null : { left, right, top, feet };
}

/** Keeps what is known of a picture. */
export const noteArt = (image: object, art: Art | null): void => { arts.set(image, art); };

/** A canvas whose pixels are read, `width` by `height` and empty. */
export function readingCanvas(width: number, height: number): CanvasRenderingContext2D {
  reader ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  reader.canvas.width = width;
  reader.canvas.height = height;
  return reader;
}

const pixels = new WeakMap<object, Uint8ClampedArray>();

/** The pixels of a picture `width` by `height`, read once: each reading makes the game wait. */
export function pixelsOf(image: CanvasImageSource, width: number, height: number): Uint8ClampedArray {
  const known = pixels.get(image);
  if (known?.length === width * height * 4) return known;
  const g = readingCanvas(width, height);
  g.drawImage(image, 0, 0, width, height);
  const { data } = g.getImageData(0, 0, width, height);
  pixels.set(image, data);
  return data;
}

/** The art of a picture drawn `width` by `height`. */
export function artOf(image: CanvasImageSource, width: number, height: number): Art | null {
  let art = arts.get(image);
  if (art !== undefined) return art;
  const g = readingCanvas(width, height);
  g.drawImage(image, 0, 0, width, height);
  arts.set(image, (art = artIn(g.getImageData(0, 0, width, height).data, width, height)));
  return art;
}

// The bars on the plates over heads: the picture the health bars of the HUD are made of (ui-party-health.png), in the colors those take
// on as health falls, and in one more for a cast, for one that failed or was interrupted, and for a shield.

const PICTURE = "/img/ui/ui-party-health.png";
/** The picture's height, and how much of it at either end is the rounding, which is never stretched. */
const TALL = 10, END = 4;

/** How high a bar is, in pixels of the screen. */
export const BAR_HIGH = 7;
/** What is behind a bar, and a pixel around it. */
export const TRACK = "rgba(0, 0, 0, 0.6)";
/** From a bar down to the letters under it. */
export const UNDER_BAR = 5;

export type BarColor = "green" | "yellow" | "orange" | "red" | "casting" | "failed" | "interrupted" | "shield" | "castingSoft" | "failedSoft" | "interruptedSoft";
/** Health turns the picture's hue as the HUD's does (.yellow, .orange and .red in game.css). */
const TURNED: Partial<Record<BarColor, number>> = { green: 0, yellow: 305, orange: 265, red: 250 };
/** The others are the picture's light and dark in a color of their own. All of these stand in until the picture is there. */
const COLORS: Record<BarColor, string> = {
  green: "#68b852", yellow: "#c8a520", orange: "#c87c1d", red: "#c81d1d",
  casting: "#ffb020", failed: "#e2452f", interrupted: "#9a9a9a", shield: "#a9d2ff",
  castingSoft: "#e6940f", failedSoft: "#cf3a26", interruptedSoft: "#808080",
};
/** How much of the picture's shine a color keeps: a cast over a head has letters on it, which a bright line would run through. */
const SHINE: Partial<Record<BarColor, number>> = { castingSoft: 0.3, failedSoft: 0.3, interruptedSoft: 0.3 };
const ROWS = Object.keys(COLORS) as BarColor[];

/** The color of a bar this full (0 to 1), as the HUD has it (ui.ts updateHealthBar). */
export const healthColor = (share: number): BarColor => (share < 0.3 ? "red" : share < 0.5 ? "orange" : share < 0.8 ? "yellow" : "green");

/** What CSS's hue-rotate makes of a color. Not every browser can do it on a canvas. */
export function turnHue([r, g, b]: [number, number, number], degrees: number): [number, number, number] {
  const cos = Math.cos((degrees * Math.PI) / 180), sin = Math.sin((degrees * Math.PI) / 180);
  const kept = (value: number) => Math.max(0, Math.min(255, Math.round(value)));
  return [
    kept(r * (0.213 + cos * 0.787 - sin * 0.213) + g * (0.715 - cos * 0.715 - sin * 0.715) + b * (0.072 - cos * 0.072 + sin * 0.928)),
    kept(r * (0.213 - cos * 0.213 + sin * 0.143) + g * (0.715 + cos * 0.285 + sin * 0.14) + b * (0.072 - cos * 0.072 - sin * 0.283)),
    kept(r * (0.213 - cos * 0.213 - sin * 0.787) + g * (0.715 - cos * 0.715 + sin * 0.715) + b * (0.072 + cos * 0.928 + sin * 0.072)),
  ];
}
/** A pixel of the picture in another color: as light or dark beside that as it was beside the picture's own middle green. */
export function tint([r, g, b]: [number, number, number], color: string, shine = 1): [number, number, number] {
  const light = (0.213 * r + 0.715 * g + 0.072 * b) / 150, own = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  return own.map((part) => Math.round(light <= 1 ? part * (0.35 + 0.65 * light) : part + (255 - part) * Math.min(0.85, (light - 1) * 1.3) * shine)) as [number, number, number];
}

let picture: HTMLImageElement | null = null;
let sheet: HTMLCanvasElement | null = null;
/** The picture in every color, one under the other, or null until it is there. */
function colored(): HTMLCanvasElement | null {
  if (sheet || typeof Image === "undefined") return sheet;
  if (!picture) { picture = new Image(); picture.src = PICTURE; }
  if (!picture.complete || !picture.naturalWidth) return null;
  const canvas = document.createElement("canvas"), wide = picture.naturalWidth;
  canvas.width = wide;
  canvas.height = TALL * ROWS.length;
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  ROWS.forEach((color, row) => {
    pen.drawImage(picture!, 0, row * TALL, wide, TALL);
    const part = pen.getImageData(0, row * TALL, wide, TALL), turn = TURNED[color];
    for (let at = 0; at < part.data.length; at += 4) {
      const was: [number, number, number] = [part.data[at]!, part.data[at + 1]!, part.data[at + 2]!];
      const now = turn === undefined ? tint(was, COLORS[color], SHINE[color]) : turnHue(was, turn);
      now.forEach((value, i) => { part.data[at + i] = value; });
    }
    pen.putImageData(part, 0, row * TALL);
  });
  return (sheet = canvas);
}

const pictures = new Map<BarColor, string>();
/** The picture in a color, as a background of CSS: the color alone until the picture is there. */
export function barPicture(color: BarColor): string {
  const have = pictures.get(color);
  if (have) return have;
  const from = colored();
  if (!from) return `linear-gradient(${COLORS[color]}, ${COLORS[color]})`;
  const canvas = document.createElement("canvas");
  canvas.width = from.width;
  canvas.height = TALL;
  canvas.getContext("2d")!.drawImage(from, 0, -ROWS.indexOf(color) * TALL);
  const made = `url("${canvas.toDataURL()}")`;
  pictures.set(color, made);
  return made;
}

/** Draws one with its top left at (x, y), `wide` and `high`, all in whole pixels. */
export function drawPlateBar(context: CanvasRenderingContext2D, color: BarColor, x: number, y: number, wide: number, high: number): void {
  if (!(wide > 0)) return;
  const from = colored();
  if (!from) {
    context.fillStyle = COLORS[color];
    context.fillRect(x, y, wide, high);
    return;
  }
  const row = ROWS.indexOf(color) * TALL, end = Math.min(Math.round((END * high) / TALL), Math.floor(wide / 2)), middle = wide - 2 * end;
  context.imageSmoothingEnabled = false;
  if (end) context.drawImage(from, 0, row, END, TALL, x, y, end, high);
  if (middle) context.drawImage(from, END, row, from.width - 2 * END, TALL, x + end, y, middle, high);
  if (end) context.drawImage(from, from.width - END, row, END, TALL, x + wide - end, y, end, high);
}

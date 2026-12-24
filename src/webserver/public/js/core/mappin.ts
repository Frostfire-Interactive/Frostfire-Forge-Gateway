/** How big round a pin's head is (px) where nothing else is said. */
export const PIN_RADIUS = 7.5;
/** How far the middle of a pin's head is above the spot marked, for a head of `radius`. */
export const pinLift = (radius: number): number => radius * 1.75;

/** How tall (screen px) a picture is drawn on the world map: no smaller zoomed out, no bigger zoomed in. */
const PICTURE_MIN = 16, PICTURE_MAX = 36;

/** How tall a picture is drawn at a zoom: a whole number of px, so one size is one stamp and not a new one for every step of a zoom. */
export const pictureHeight = (zoom: number): number => Math.round(Math.max(PICTURE_MIN, Math.min(PICTURE_MAX, 14 + zoom * 5)));

export function drawMapPicture(ctx: CanvasRenderingContext2D, picture: HTMLImageElement, x: number, y: number, zoom: number, centred = false): number {
  const tall = pictureHeight(zoom);
  const stamp = pictureStamp(picture, tall);
  const top = centred ? y - tall / 2 : y - tall;
  ctx.drawImage(stamp.canvas, Math.round(x - stamp.width / 2), Math.round(top), stamp.width, stamp.height);
  return top;
}

interface Stamp { canvas: HTMLCanvasElement; width: number; height: number }
const stamps = new Map<string, Stamp>();

function pictureStamp(picture: HTMLImageElement, tall: number): Stamp {
  // Drawn at the screen's own pixels, so it is as sharp as the map under it.
  const density = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  const key = `${picture.src}|${tall}|${density}`;
  const kept = stamps.get(key);
  if (kept) return kept;

  const width = Math.max(1, Math.round(tall * (picture.naturalWidth / picture.naturalHeight))), height = tall;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * density);
  canvas.height = Math.ceil(height * density);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  }
  const stamp = { canvas, width, height };
  stamps.set(key, stamp);
  return stamp;
}

/** Room round a pin's outline for its shadow. */
const PIN_MARGIN = 6;
const PIN_EDGE = "#fffaf0";

/** Draws a pin of `color` with its point at (x, y), from a stamp: the world map draws a hundred of them each frame. */
export function drawMapPin(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, radius = PIN_RADIUS): void {
  // Drawn at the screen's own pixels, so it is as sharp as the map under it.
  const density = Math.min(3, Math.max(1, ctx.getTransform().a || 1, window.devicePixelRatio || 1));
  const key = `pin|${color}|${radius}|${density}`;
  let stamp = stamps.get(key);
  if (!stamp) {
    const width = Math.ceil((radius + PIN_MARGIN) * 2), height = Math.ceil(pinLift(radius) + radius + PIN_MARGIN * 2);
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * density);
    canvas.height = Math.ceil(height * density);
    const pin = canvas.getContext("2d");
    if (pin) {
      pin.scale(density, density);
      paintPin(pin, width / 2, height - PIN_MARGIN, color, radius, density);
    }
    stamp = { canvas, width, height };
    stamps.set(key, stamp);
  }
  ctx.drawImage(stamp.canvas, Math.round(x - stamp.width / 2), Math.round(y + PIN_MARGIN - stamp.height), stamp.width, stamp.height);
}

/** A round head that narrows to a point, a thin light edge round it and a light dot in its middle. */
function paintPin(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, r: number, density: number): void {
  const cy = y - pinLift(r), turn = Math.PI * 0.2;
  ctx.beginPath();
  ctx.arc(x, cy, r, Math.PI - turn, turn);
  ctx.quadraticCurveTo(x + r * 0.45, cy + r * 1.05, x, y);
  ctx.quadraticCurveTo(x - r * 0.45, cy + r * 1.05, x - r * Math.cos(turn), cy + r * Math.sin(turn));
  ctx.closePath();
  // (a shadow is not scaled with what is drawn)
  ctx.shadowColor = "rgba(10, 20, 30, 0.45)";
  ctx.shadowBlur = 3 * density;
  ctx.shadowOffsetY = density;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = 1.25;
  ctx.lineJoin = "round";
  ctx.strokeStyle = PIN_EDGE;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, cy, r * 0.38, 0, Math.PI * 2);
  ctx.fillStyle = PIN_EDGE;
  ctx.fill();
}

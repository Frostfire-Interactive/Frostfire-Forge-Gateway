// The painted land of the world map, seen from far: each zone in the color of its kind over the map's own tiles, with a little
// light on the water round the coast; and the stone round caves and the shadow of halls. Painted once for a map, as the blurs
// are too slow for every frame; worldmap.ts draws it scaled.
import { lightenPixels, paintSoft } from "./softpaint.js";
import { clearRock, drawnPart, hasRock, rockShare, waterShare, type Rect } from "./worldmapview.js";

/** How many px the longer side of the painting has: enough for stone and shadow. */
const PAINT_SIDE = 2048;
/** Room round the land for its shadow, in tiles for each tile the land is long. */
const ROOM = 0.055;

/** A zone and the color it is painted in; without one it shows the map's own tiles alone. */
export interface PaintedZone { path: Path2D; color?: string }
/** The painting, and the part of the map (tiles) it covers. */
export interface LandPainting { canvas: HTMLCanvasElement; at: Rect }

/** How much smaller the picture of the water is than the painting: it is read px by px. */
const WATER_SHRINK = 2;

/** The water of the map's picture over `at`, as a picture that is clear on land; null when the picture may not be read. */
function waterOf(image: HTMLImageElement, size: { w: number; h: number }, at: Rect, width: number, height: number): HTMLCanvasElement | null {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width / WATER_SHRINK);
  canvas.height = Math.ceil(height / WATER_SHRINK);
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  const sx = canvas.width / at.w, sy = canvas.height / at.h;
  g.imageSmoothingQuality = "high";
  g.drawImage(image, -at.x * sx, -at.y * sy, size.w * sx, size.h * sy);
  try {
    const px = g.getImageData(0, 0, canvas.width, canvas.height), d = px.data;
    for (let i = 0; i < d.length; i += 4) d[i + 3] = Math.round(d[i + 3] * waterShare(d[i], d[i + 1], d[i + 2]));
    g.putImageData(px, 0, 0);
    return canvas;
  } catch {
    return null;
  }
}

/** The part `at` of the map's picture, a little brighter and richer in color, `width` px wide; null when it may not be read. */
function litGround(image: HTMLImageElement, size: { w: number; h: number }, at: Rect, width: number, height: number): HTMLCanvasElement | null {
  const canvas = Object.assign(document.createElement("canvas"), { width, height }), g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  const scale = PAINT_SIDE / Math.max(at.w, at.h);
  g.imageSmoothingQuality = "high";
  g.drawImage(image, -at.x * scale, -at.y * scale, size.w * scale, size.h * scale);
  try {
    const px = g.getImageData(0, 0, width, height);
    lightenPixels(px.data, 1.05, 1.25);
    g.putImageData(px, 0, 0);
    return canvas;
  } catch {
    return null;
  }
}

/** Paints the land. `image` is the map's baked picture, drawn over `size` (tiles). */
export function paintLand(land: Rect, zones: readonly PaintedZone[], image: HTMLImageElement, size: { w: number; h: number }): LandPainting | null {
  const long = Math.max(land.w, land.h), room = long * ROOM;
  // a land with no sea round it goes on past its zones: all of the map is painted
  const at = seaRound(image) ? { x: land.x - room, y: land.y - room, w: land.w + room * 2, h: land.h + room * 2 } : { x: 0, y: 0, w: size.w, h: size.h };
  const scale = PAINT_SIDE / Math.max(at.w, at.h);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(at.w * scale);
  canvas.height = Math.ceil(at.h * scale);
  // the ground is painted on its own, so its water can be cut out of it
  const ground = document.createElement("canvas");
  ground.width = canvas.width;
  ground.height = canvas.height;
  const sea = canvas.getContext("2d"), g = ground.getContext("2d");
  if (!sea || !g) return null;
  for (const c of [sea, g]) {
    // The paths are in tiles; a blur is in the canvas's own px, whatever the transform.
    c.setTransform(scale, 0, 0, scale, -at.x * scale, -at.y * scale);
    c.lineJoin = "round";
  }
  const all = new Path2D();
  for (const zone of zones) all.addPath(zone.path);
  const line = (g: CanvasRenderingContext2D, path: Path2D, color: string, alpha: number, width: number, blur: number) => {
    g.save();
    g.globalAlpha = alpha;
    g.lineWidth = width * long;
    paintSoft(g, blur * long * scale, color, () => g.stroke(path));
    g.restore();
  };
  // a little light on the water along the coast
  line(sea, all, "#7cc9c6", 0.34, 0.013, 0.005);
  // the lakes, which the ground is cut away over; round the land the sea is the page's own
  sea.save();
  sea.clip(all, "evenodd");
  sea.fillStyle = "#4a9fae";
  sea.fillRect(at.x, at.y, at.w, at.h);
  sea.restore();
  // the map's own ground, which stays seen where there is no zone
  const lit = litGround(image, size, at, canvas.width, canvas.height);
  const layGround = () => {
    if (lit) g.drawImage(lit, at.x, at.y, canvas.width / scale, canvas.height / scale);
    else g.drawImage(image, 0, 0, size.w, size.h);
  };
  g.imageSmoothingQuality = "high";
  layGround();

  for (const zone of zones) {
    // zone by zone, so one that lies in another covers it
    g.save();
    g.clip(zone.path, "evenodd");
    layGround();
    g.restore();
    const color = zone.color;
    if (color) {
      g.globalAlpha = 0.5;
      g.fillStyle = color;
      g.fill(zone.path, "evenodd");
      g.globalAlpha = 1;
    }
    // darker toward its borders, so each zone stands out from the next
    g.save();
    g.clip(zone.path, "evenodd");
    line(g, zone.path, "#1a1a10", 0.3, 0.0165, 0.008);
    g.restore();
  }
  const water = waterOf(image, size, at, canvas.width, canvas.height);
  if (water) {
    g.globalCompositeOperation = "destination-out";
    g.drawImage(water, at.x, at.y, at.w, at.h);
  }
  sea.drawImage(ground, at.x, at.y, canvas.width / scale, canvas.height / scale);
  return { canvas, at };
}

/** The stone a zone of a cave map is painted in when neither its color nor its kind says. */
const STONE = "#5a5048";
/** How much brighter the caves are than their tiles: the game lights them, the map has no lamp. */
const CAVE_LIGHT = 1.45;
/** The light for a picture: a cave has rock in it, a dungeon under the open sky does not and stays as its tiles are. */
const lightFor = (px: Uint8ClampedArray): number => (hasRock(px) ? CAVE_LIGHT : 1);

const cutRocks = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
/** A picture of a cave map without its rock, so the painted stone shows between the caves; the picture as it is when it may not be read. */
export function cutRock(image: HTMLImageElement): HTMLCanvasElement | HTMLImageElement {
  const had = cutRocks.get(image);
  if (had) return had;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g || !canvas.width || !canvas.height) return image;
  try {
    g.drawImage(image, 0, 0);
    const px = g.getImageData(0, 0, canvas.width, canvas.height), d = px.data, light = lightFor(d);
    for (let i = 0; i < d.length; i += 4) {
      const rock = rockShare(d[i], d[i + 1], d[i + 2]);
      if (rock >= 1) { d[i + 3] = 0; continue; }
      for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, d[i + c] * light);
      d[i + 3] = Math.round(d[i + 3] * (1 - rock));
    }
    g.putImageData(px, 0, 0);
  } catch {
    return image;
  }
  cutRocks.set(image, canvas);
  return canvas;
}

/** Paints the stone of a cave map: each zone in its color, with the caves pressed into it. The caves are drawn over it (cutRock). */
export function paintStone(land: Rect, zones: readonly PaintedZone[], image: HTMLImageElement, size: { w: number; h: number }): LandPainting | null {
  const long = Math.max(land.w, land.h), room = long * ROOM;
  const at = { x: land.x - room, y: land.y - room, w: land.w + room * 2, h: land.h + room * 2 };
  const scale = PAINT_SIDE / Math.max(at.w, at.h);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(at.w * scale);
  canvas.height = Math.ceil(at.h * scale);
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.setTransform(scale, 0, 0, scale, -at.x * scale, -at.y * scale);
  g.lineJoin = "round";
  const all = new Path2D();
  for (const zone of zones) all.addPath(zone.path);
  // the stone stands up from the dark round it
  g.save();
  g.lineWidth = 0.03 * long;
  paintSoft(g, 0.012 * long * scale, "rgba(12, 14, 20, 0.6)", () => g.stroke(all));
  g.restore();
  for (const zone of zones) {
    g.fillStyle = zone.color ?? STONE;
    g.fill(zone.path, "evenodd");
    g.save();
    g.clip(zone.path, "evenodd");
    g.lineWidth = 0.02 * long;
    paintSoft(g, 0.009 * long * scale, "rgba(14, 14, 20, 0.45)", () => g.stroke(zone.path));
    g.restore();
  }
  // the shadow the stone throws round each cave
  const caves = cutRock(image);
  if (caves !== image) {
    g.save();
    g.globalAlpha = 0.85;
    g.imageSmoothingQuality = "high";
    paintSoft(g, Math.max(1, 0.0012 * long * scale), "#000", () => g.drawImage(caves, 0, 0, size.w, size.h));
    g.restore();
  }
  return { canvas, at };
}

const cutHalls = new WeakMap<HTMLImageElement, HTMLCanvasElement | null>();
/** The sharp picture of a map of halls in the rock (`tiles` wide) without its rock, as cutRock; null when it may not be read. */
export function cutSharpRock(image: HTMLImageElement, tiles: number): HTMLCanvasElement | null {
  const had = cutHalls.get(image);
  if (had !== undefined) return had;
  let cut: HTMLCanvasElement | null = null;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (g && canvas.width && canvas.height) try {
    g.drawImage(image, 0, 0);
    const px = g.getImageData(0, 0, canvas.width, canvas.height);
    clearRock(px.data, canvas.width, canvas.height, Math.max(1, Math.round(canvas.width / tiles)), lightFor(px.data));
    g.putImageData(px, 0, 0);
    cut = canvas;
  } catch { /* the plain picture shows */ }
  cutHalls.set(image, cut);
  return cut;
}

/** Room round the halls for their shadow, and how far it is blurred, for each tile they are long. */
const HALL_ROOM = 0.06, HALL_SHADOW = 0.009;

/** Paints what lies under a map of halls in the rock that has no zones, such as a dungeon: their soft shadow. The halls are drawn over it. `land` is the part it is seen by. */
export function paintHalls(image: HTMLImageElement, size: { w: number; h: number }): (LandPainting & { land: Rect }) | null {
  const halls = cutRock(image);
  if (!(halls instanceof HTMLCanvasElement)) return null;
  const px = halls.getContext("2d")?.getImageData(0, 0, halls.width, halls.height).data;
  const part = px && drawnPart(px, halls.width, halls.height);
  if (!part) return null;
  const perTile = size.w / halls.width, land = { x: part.x * perTile, y: part.y * perTile, w: part.w * perTile, h: part.h * perTile };
  const long = Math.max(land.w, land.h), room = long * HALL_ROOM;
  const at = { x: land.x - room, y: land.y - room, w: land.w + room * 2, h: land.h + room * 2 };
  const scale = PAINT_SIDE / Math.max(at.w, at.h), canvas = document.createElement("canvas");
  canvas.width = Math.ceil(at.w * scale);
  canvas.height = Math.ceil(at.h * scale);
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.imageSmoothingQuality = "high";
  g.globalAlpha = 0.7;
  paintSoft(g, long * HALL_SHADOW * scale, "#000", () => g.drawImage(halls, -at.x * scale, -at.y * scale, size.w * scale, size.h * scale));
  return { canvas, at, land };
}

/** The color a picture has along its edge, or null when it may not be read. One that fades out there counts by how much of it is left. */
function edgeOf(image: HTMLImageElement): number[] | null {
  const side = 16, canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  try {
    g.imageSmoothingQuality = "high";
    g.drawImage(image, 0, 0, side, side);
    const { data } = g.getImageData(0, 0, side, side), sum = [0, 0, 0];
    let seen = 0;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      if (x > 0 && y > 0 && x < side - 1 && y < side - 1) continue;
      const at = (y * side + x) * 4;
      const left = data[at + 3];
      if (left < 8) continue;
      for (let c = 0; c < 3; c++) sum[c] += data[at + c] * left;
      seen += left;
    }
    return seen ? sum.map((v) => Math.round(v / seen)) : null;
  } catch {
    return null;
  }
}

/** The color round an uploaded picture that does not fill the screen: the one its own edge has. */
export function edgeColor(image: HTMLImageElement): string | null {
  const color = edgeOf(image);
  return color && `rgb(${color.join(", ")})`;
}

/** Whether the map ends in water, so the sea goes on round it. */
export function seaRound(image: HTMLImageElement): boolean {
  const color = edgeOf(image);
  return !color || waterShare(color[0], color[1], color[2]) > 0.5;
}

/** Whether the map ends in solid rock: a cave map. */
export function rockRound(image: HTMLImageElement): boolean {
  const color = edgeOf(image);
  return color !== null && rockShare(color[0], color[1], color[2]) > 0.5;
}

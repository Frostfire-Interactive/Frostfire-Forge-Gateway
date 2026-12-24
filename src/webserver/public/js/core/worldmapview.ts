// Where the world map's view may be, and where its names go: worked out here, drawn by worldmap.ts.

/** A part of the map, in tiles. */
export interface Rect { x: number; y: number; w: number; h: number }
/** A part of the screen, in px. */
export interface Box { left: number; top: number; right: number; bottom: number }

/** The land of a map: what its zones cover together, or null for a map without zones. */
export function landOf(zones: ReadonlyArray<{ bbox: Rect }>): Rect | null {
  if (!zones.length) return null;
  const x = Math.min(...zones.map((z) => z.bbox.x)), y = Math.min(...zones.map((z) => z.bbox.y));
  return {
    x, y,
    w: Math.max(...zones.map((z) => z.bbox.x + z.bbox.w)) - x,
    h: Math.max(...zones.map((z) => z.bbox.y + z.bbox.h)) - y,
  };
}

/** The zoom (px a tile) at which all of `part` is on a w x h screen, with `margin` px round it. */
export function wholeZoom(part: Rect, w: number, h: number, margin: number): number {
  if (!(part.w > 0) || !(part.h > 0)) return 1;
  return Math.min(Math.max(1, w - margin * 2) / part.w, Math.max(1, h - margin * 2) / part.h);
}

/** The middle of the view along one side of the map: a side that fits the screen is centered, a longer one stays within `margin` px of its ends. */
export function heldAxis(at: number, from: number, length: number, screen: number, zoom: number, margin: number): number {
  const half = (screen / 2 - margin) / zoom;
  return length <= half * 2 ? from + length / 2 : Math.min(from + length - half, Math.max(from + half, at));
}

/** How much of the map's real tiles show over the painted land: none from far, all from close. */
export function realness(zoom: number, from = 0.16, to = 0.45): number {
  const t = Math.min(1, Math.max(0, (zoom - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

type Point = readonly number[];
/** A corner of a border: the curve round it goes from `from` to `to`. A corner left sharp has all three on one spot. */
export interface Bend { at: Point; from: Point; to: Point }

/** How far `at` is from a line of corners. */
function awayFrom(at: Point, line: readonly Point[]): number {
  let least = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!, dx = line[i]![0]! - ax!, dy = line[i]![1]! - ay!, long = dx * dx + dy * dy;
    const t = long > 0 ? Math.min(1, Math.max(0, ((at[0]! - ax!) * dx + (at[1]! - ay!) * dy) / long)) : 0;
    least = Math.min(least, Math.hypot(at[0]! - ax! - dx * t, at[1]! - ay! - dy * t));
  }
  return least;
}
const apart = (a: readonly Point[], b: readonly Point[]): number => Math.max(...a.map((at) => awayFrom(at, b)), ...b.map((at) => awayFrom(at, a)));

/** A stretch of a zone's border between two corners it shares with other zones. `line` starts at the lesser of its ends. */
interface Stretch { zone: number; line: readonly Point[]; back: boolean }

/**
 * The zones' borders with one line where two of them run side by side. A map's zones are often simplified each on its own,
 * so along one border the one may have a corner the other has not: drawn as they are, there are two lines with a gap between.
 * Stretches between the same two corners no more than `within` tiles apart become the one with the most corners. Where a
 * zone passes by a corner that two others share, its border goes through that corner. Everything else stays as it is.
 */
export function sharedBorders(outlines: ReadonlyArray<readonly Point[][]>, within: number): Point[][][] {
  const owners = new Map<string, Set<number>>();
  outlines.forEach((rings, zone) => { for (const ring of rings) for (const at of ring) (owners.get(String(at)) ?? owners.set(String(at), new Set()).get(String(at))!).add(zone); });
  const byEnds = new Map<string, Stretch[]>();
  const cut = outlines.map((rings, zone) => rings.map((ring) => {
    const shared = ring.flatMap((at, i) => (owners.get(String(at))!.size > 1 ? [i] : []));
    if (shared.length < 2) return ring;
    return shared.map((from, n) => {
      const to = shared[(n + 1) % shared.length]!, line: Point[] = [ring[from]!];
      for (let i = from; i !== to;) { i = (i + 1) % ring.length; line.push(ring[i]!); }
      const back = String(line[0]) > String(line.at(-1));
      const stretch: Stretch = { zone, line: back ? line.reverse() : line, back };
      const ends = `${stretch.line[0]}|${stretch.line.at(-1)}`;
      if (!byEnds.has(ends)) byEnds.set(ends, []);
      byEnds.get(ends)!.push(stretch);
      return stretch;
    });
  }));

  // two zones can have several stretches between the same two corners (their border, and the coast round each): only those side by side are one
  const alone: Stretch[] = [];
  for (const stretches of byEnds.values()) {
    const lines: Stretch[][] = [];
    for (const stretch of stretches.sort((a, b) => b.line.length - a.line.length)) {
      let beside: Stretch[] | null = null, least = within;
      for (const line of lines) {
        const gap = line.some((other) => other.zone === stretch.zone) ? Infinity : apart(stretch.line, line[0]!.line);
        if (gap <= least) { least = gap; beside = line; }
      }
      if (beside) { stretch.line = beside[0]!.line; beside.push(stretch); }
      else lines.push([stretch]);
    }
    for (const line of lines) if (line.length === 1) alone.push(line[0]!);
  }

  // a stretch no other zone has, beside two that meet at a corner it does not have. Of three such, only the one that
  // moves the least goes through the corner of the others.
  const from = new Map<string, Stretch[]>();
  for (const stretch of alone) for (const end of [stretch.line[0]!, stretch.line.at(-1)!]) from.set(String(end), [...(from.get(String(end)) ?? []), stretch]);
  const outward = (stretch: Stretch, end: Point) => (String(stretch.line[0]) === String(end) ? stretch.line : [...stretch.line].reverse());
  const ways: Array<{ gap: number; stretch: Stretch; one: Stretch; two: Stretch; line: Point[] }> = [];
  for (const stretch of alone) {
    const first = stretch.line[0]!, last = stretch.line.at(-1)!;
    for (const one of from.get(String(first)) ?? []) for (const two of from.get(String(last)) ?? []) {
      if (one.zone === stretch.zone || two.zone === stretch.zone || one.zone === two.zone) continue;
      const there = outward(one, first), on = outward(two, last);
      if (String(there.at(-1)) !== String(on.at(-1))) continue;
      const line = [...there, ...[...on].reverse().slice(1)], gap = apart(line, stretch.line);
      if (gap <= within) ways.push({ gap, stretch, one, two, line });
    }
  }
  const settled = new Set<Stretch>();
  for (const { stretch, one, two, line } of ways.sort((a, b) => a.gap - b.gap)) {
    if (settled.has(stretch) || settled.has(one) || settled.has(two)) continue;
    stretch.line = line;
    settled.add(stretch).add(one).add(two);
  }

  return cut.map((rings) => rings.map((parts) => {
    if (!parts.length || Array.isArray(parts[0])) return [...(parts as readonly Point[])];
    return (parts as Stretch[]).flatMap(({ line, back }) => (back ? [...line].reverse() : [...line]).slice(0, -1));
  }));
}

/** The spots where more than two borders meet, as "x,y": rounded, the zones round them would come apart. */
export function meetings(outlines: ReadonlyArray<readonly Point[][]>): Set<string> {
  const beside = new Map<string, Set<string>>();
  for (const rings of outlines) for (const ring of rings) {
    ring.forEach((at, i) => {
      const key = String(at), others = beside.get(key) ?? new Set<string>();
      others.add(String(ring[(i + 1) % ring.length])).add(String(ring[(i + ring.length - 1) % ring.length]));
      beside.set(key, others);
    });
  }
  return new Set([...beside].filter(([, others]) => others.size > 2).map(([key]) => key));
}

/** A border with its corners rounded: each starts to bend `reach` tiles before the corner, or halfway along a shorter side. */
export function rounded(ring: readonly Point[], reach: number, sharp: ReadonlySet<string>): Bend[] {
  const toward = (at: Point, next: Point): Point => {
    const long = Math.hypot(next[0] - at[0], next[1] - at[1]), t = long > 0 ? Math.min(0.5, reach / long) : 0;
    return [at[0] + (next[0] - at[0]) * t, at[1] + (next[1] - at[1]) * t];
  };
  return ring.map((at, i) => sharp.has(String(at)) ? { at, from: at, to: at }
    : { at, from: toward(at, ring[(i + ring.length - 1) % ring.length]), to: toward(at, ring[(i + 1) % ring.length]) });
}

/** How far in from each side of the map its water fades into the sea round it, in tiles: most of the way to the land. */
export function shoreFades(land: Rect, w: number, h: number): { left: number; top: number; right: number; bottom: number } {
  const fade = (gap: number) => Math.max(0, Math.min(400, gap * 0.8));
  return { left: fade(land.x), top: fade(land.y), right: fade(w - land.x - land.w), bottom: fade(h - land.y - land.h) };
}

/** "Level 1 to 18", from a zone's levels, or "" for a zone without them. */
export function levelWords(levels: unknown): string {
  if (!Array.isArray(levels)) return "";
  const [from, to] = levels.map(Number);
  if (!(from > 0)) return "";
  return to > from ? `Level ${from} to ${to}` : `Level ${from}`;
}

export const overlaps = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** Where a name of `width` px beside a mark at (x, y) covers nothing in `taken`: right of it, left, under or over. Null when it has no room. */
export function besideMark(x: number, y: number, radius: number, width: number, tall: number, taken: readonly Box[]): { x: number; y: number; align: "left" | "right" | "center"; box: Box } | null {
  const away = radius + 4, half = tall / 2;
  const spots: Array<[number, number, "left" | "right" | "center"]> = [[away, 0, "left"], [-away, 0, "right"], [0, away + half, "center"], [0, -away - half, "center"]];
  for (const [dx, dy, align] of spots) {
    const left = x + dx - (align === "left" ? 0 : align === "right" ? width : width / 2);
    const box = { left: left - 2, top: y + dy - half, right: left + width + 2, bottom: y + dy + half };
    if (!taken.some((other) => overlaps(box, other))) return { x: x + dx, y: y + dy, align, box };
  }
  return null;
}

/** Where a name that is always written goes: over the mark, under it, or beside it, where it covers the least of `taken`. `y` is its baseline and `x` its middle. */
export function nameRound(x: number, y: number, radius: number, width: number, taken: readonly Box[], tall = 14): { x: number; y: number; box: Box } {
  const side = radius + 5 + width / 2;
  let best: { x: number; y: number; box: Box } | null = null, least = Infinity;
  for (const [dx, bottom] of [[0, -radius - 3], [0, radius + 3 + tall], [side, tall / 2], [-side, tall / 2]] as const) {
    const box = { left: x + dx - width / 2 - 2, right: x + dx + width / 2 + 2, top: y + bottom - tall, bottom: y + bottom };
    const covered = taken.reduce((sum, other) => sum + (overlaps(box, other) ? (Math.min(box.right, other.right) - Math.max(box.left, other.left)) * (Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top)) : 0), 0);
    if (covered < least) [best, least] = [{ x: x + dx, y: y + bottom - 3, box }, covered];
    if (!covered) break;
  }
  return best!;
}

/**
 * Where a zone's name goes, in tiles: near the middle of the zone, inside it, and off the places named on it and the other
 * zones' `names` (with their size on the screen).
 * `width` and `tall` are the name's size on the screen at `zoom`, the furthest out it is drawn: closer, it only has more room.
 */
export function zoneNameSpot(
  middle: { x: number; y: number }, zoom: number, width: number, tall: number,
  inside: (x: number, y: number) => boolean, marks: ReadonlyArray<{ x: number; y: number; weight: number }>,
  names: ReadonlyArray<{ x: number; y: number; width: number }> = [],
): { x: number; y: number } {
  let best = middle, least = Infinity;
  const halfW = width / 2 + 9, halfH = tall / 2 + 8;
  for (let dy = -90; dy <= 90; dy += 9) for (let dx = -135; dx <= 135; dx += 9) {
    const x = middle.x + dx / zoom, y = middle.y + dy / zoom;
    let cost = Math.hypot(dx, dy) * 0.12;
    if (cost >= least) continue;
    for (const mark of marks) if (Math.abs(mark.x - x) * zoom < halfW && Math.abs(mark.y - y) * zoom < halfH) cost += mark.weight;
    for (const name of names) if (Math.abs(name.x - x) * zoom < (name.width + width) / 2 + 8 && Math.abs(name.y - y) * zoom < tall + 4) cost += 80;
    for (const fx of [-0.5, -0.25, 0, 0.25, 0.5]) for (const fy of [-0.5, 0.5]) {
      if (cost < least && !inside(x + (fx * width) / zoom, y + (fy * tall) / zoom)) cost += 6;
    }
    if (cost < least) { least = cost; best = { x, y }; }
  }
  return best;
}

/** How much of a px of the map's picture is water, 0 to 1: water is far bluer than it is red, and greener than it is red. */
export function waterShare(r: number, g: number, b: number): number {
  if (b <= 0 || g <= r) return 0;
  return Math.min(1, Math.max(0, ((b - r) / b - 0.3) / 0.2));
}

/** How much of a px of the map's picture is solid rock, 0 to 1: a cave map draws the rock between its caves in black. */
export function rockShare(r: number, g: number, b: number): number {
  return Math.min(1, Math.max(0, (26 - Math.max(r, g, b)) / 16));
}

/** Whether a picture (RGBA) has solid rock in it, a twentieth of what is drawn or more: that of a cave, not of a place under the open sky. */
export function hasRock(px: Uint8ClampedArray): boolean {
  let drawn = 0, rock = 0;
  for (let at = 0; at < px.length; at += 4) {
    if (px[at + 3]! < 128) continue;
    drawn++;
    if (rockShare(px[at]!, px[at + 1]!, px[at + 2]!) >= 1) rock++;
  }
  return drawn > 0 && rock * 20 >= drawn;
}

/**
 * Clears the solid rock of a picture drawn from tile art (RGBA, `tile` px a tile) and lights what is left. The rock is
 * the black tiles and the black that joins them, so the dark inside of a doorway or between two stones of a wall stays.
 */
export function clearRock(px: Uint8ClampedArray, width: number, height: number, tile: number, light: number): void {
  const black = (at: number) => rockShare(px[at * 4]!, px[at * 4 + 1]!, px[at * 4 + 2]!) >= 1;
  const rock = new Uint8Array(width * height), line = new Int32Array(width * height);
  let end = 0;
  for (let ty = 0; ty + tile <= height; ty += tile) for (let tx = 0; tx + tile <= width; tx += tile) {
    let solid = true;
    for (let y = ty; y < ty + tile && solid; y++) for (let x = tx; x < tx + tile; x++) if (!black(y * width + x)) { solid = false; break; }
    if (!solid) continue;
    for (let y = ty; y < ty + tile; y++) for (let x = tx; x < tx + tile; x++) { rock[y * width + x] = 1; line[end++] = y * width + x; }
  }
  const reach = (at: number) => {
    if (rock[at] || !black(at)) return;
    rock[at] = 1;
    line[end++] = at;
  };
  for (let next = 0; next < end; next++) {
    const at = line[next]!, x = at % width;
    if (x > 0) reach(at - 1);
    if (x < width - 1) reach(at + 1);
    if (at >= width) reach(at - width);
    if (at < width * (height - 1)) reach(at + width);
  }
  for (let at = 0; at < rock.length; at++) {
    if (rock[at]) { px[at * 4 + 3] = 0; continue; }
    for (let c = 0; c < 3; c++) px[at * 4 + c] = px[at * 4 + c]! * light;
  }
}

/** The part of a picture (RGBA) that is not clear, in px; null when all of it is. */
export function drawnPart(px: Uint8ClampedArray, width: number, height: number): Rect | null {
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (px[(y * width + x) * 4 + 3]! < 128) continue;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    bottom = y;
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

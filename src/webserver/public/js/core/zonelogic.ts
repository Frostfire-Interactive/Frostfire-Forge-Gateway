export interface ClientZone {
  name: string;
  text?: string;
  music?: string;
  kind?: string;
  /** The color the world map paints it in, "#rrggbb", where the map says. */
  color?: string;
  /** The levels it is for, from and to, where the map says. */
  levels?: number[];
  /** The rule sets its marked tiles go by, one for each activity done on tiles. */
  rules?: number[];
  /** The fishing ground it had before there were rule sets. It is read until the zone is saved with `rules`. */
  fishing?: number;
  bbox: { x: number; y: number; w: number; h: number };
  outline: number[][][];
}

/** A map's zones as a list: the map editor keeps them by name (the key is the name), the map sends a list. */
export function zonesList(zones: ClientZone[] | Record<string, ClientZone> | null | undefined): ClientZone[] {
  if (!zones) return [];
  if (Array.isArray(zones)) return zones;
  return Object.entries(zones).map(([name, zone]) => ({ ...zone, name }));
}

/** The zones of one kind as the storms read them (`deserts`, `snowfields`): name, box and outline. */
export function zonesOfKind(zones: ClientZone[] | null | undefined, kind: string): Array<Pick<ClientZone, "name" | "bbox" | "outline">> {
  return (zones || []).filter((zone) => zone.kind === kind).map(({ name, bbox, outline }) => ({ name, bbox, outline }));
}

export function zoneMusicAction(wanted: string | null, playing: string | null, fading: readonly string[]): "keep" | "start" | "revive" | "stop" {
  if (wanted === playing) return "keep";
  if (wanted === null) return playing === null ? "keep" : "stop";
  return fading.includes(wanted) ? "revive" : "start";
}

/** How long zone music takes to fade in from silence, and to fade out to silence, in seconds. */
export const ZONE_MUSIC_FADE = 5;

export function fadePoints(from: number, to: number, seconds: number, steps = 16): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  for (let i = 1; i <= steps; i++) {
    const p = i / steps;
    const level = to >= from ? from + (to - from) * p * p : to + (from - to) * (1 - p) * (1 - p);
    points.push([seconds * p, level]);
  }
  return points;
}

function ringArea(ring: number[][]): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  }
  return Math.abs(sum) / 2;
}

export function zoneArea(zone: ClientZone): number {
  return (zone.outline || []).reduce((total, ring) => total + ringArea(ring), 0);
}

function inside(zone: ClientZone, x: number, y: number): boolean {
  const b = zone.bbox;
  if (!b || x < b.x || y < b.y || x > b.x + b.w || y > b.y + b.h) return false;
  let hit = false;
  for (const ring of zone.outline || []) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

/**
 * Which tiles of a `w` x `h` block at tile (`x0`, `y0`) have their middle in a zone, row by row (1: in one): the answers
 * of inAnyZone, worked out a row at a time. Asked tile by tile, a zone with hundreds of corners is walked round for each.
 */
export function zoneTiles(zones: Array<Pick<ClientZone, "bbox" | "outline">> | null | undefined, x0: number, y0: number, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h), flips = new Uint8Array(w + 1);
  for (const { bbox, outline } of zones || []) {
    if (!bbox || x0 + w < bbox.x || y0 + h < bbox.y || x0 > bbox.x + bbox.w || y0 > bbox.y + bbox.h) continue;
    for (let y = 0; y < h; y++) {
      const py = y0 + y + 0.5;
      if (py < bbox.y || py > bbox.y + bbox.h) continue;
      // each side of the outline this row crosses turns every tile left of the crossing over
      flips.fill(0);
      for (const ring of outline || []) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
        if (yi! > py === yj! > py) continue;
        const at = ((xj! - xi!) * (py - yi!)) / (yj! - yi!) + xi!;
        // the tiles x with x0 + x + 0.5 < at
        flips[Math.min(w, Math.max(0, Math.ceil(at - x0 - 0.5)))]! ^= 1;
      }
      let inside = 0;
      for (let x = w; x > 0; x--) {
        inside ^= flips[x]!;
        const px = x0 + x - 0.5;
        if (inside && px >= bbox.x && px <= bbox.x + bbox.w) out[y * w + x - 1] = 1;
      }
    }
  }
  return out;
}

/** Whether a point in tiles is inside any of `zones`. */
export function inAnyZone(zones: Array<Pick<ClientZone, "bbox" | "outline">> | null | undefined, x: number, y: number): boolean {
  return (zones || []).some((zone) => inside(zone as ClientZone, x, y));
}

function containing(zones: ClientZone[] | null | undefined, x: number, y: number, keep: (zone: ClientZone) => boolean): ClientZone | null {
  let best: ClientZone | null = null, bestArea = Infinity;
  for (const zone of zones || []) {
    if (!keep(zone) || !inside(zone, x, y)) continue;
    const area = zoneArea(zone);
    // the smallest zone wins; of two the same size, the later one
    if (area <= bestArea) { best = zone; bestArea = area; }
  }
  return best;
}

function edgeDistance(zone: ClientZone, x: number, y: number): number {
  let best = Infinity;
  for (const ring of zone.outline || []) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j], [bx, by] = ring[i];
      const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
      const t = length > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
      best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
    }
  }
  return best;
}

export function zoneLabelPoint(zone: ClientZone, grid = 20): { x: number; y: number } {
  const b = zone.bbox;
  let best = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, bestDistance = -1;
  for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) {
    const x = b.x + ((i + 0.5) * b.w) / grid, y = b.y + ((j + 0.5) * b.h) / grid;
    if (!inside(zone, x, y)) continue;
    const distance = edgeDistance(zone, x, y);
    if (distance > bestDistance) { best = { x, y }; bestDistance = distance; }
  }
  return best;
}

/** The zone a point is in: the smallest of those it is in, or null. */
export function zoneAt(zones: ClientZone[] | null | undefined, x: number, y: number): ClientZone | null {
  return containing(zones, x, y, () => true);
}

/** The zone a point is in, or where it is in none and the map has a title (a dungeon's name), one that is the whole map. */
export function zoneOrTitle(zones: ClientZone[] | null | undefined, title: string | null | undefined, x: number, y: number): ClientZone | null {
  return zoneAt(zones, x, y) ?? (title ? { name: title, bbox: { x: 0, y: 0, w: 0, h: 0 }, outline: [] } : null);
}

/** The music at a point: that of the smallest zone with music the point is in, or null. */
export function musicAt(zones: ClientZone[] | null | undefined, x: number, y: number): string | null {
  return containing(zones, x, y, (zone) => !!zone.music)?.music ?? null;
}

export interface BannerState {
  current: string | null;
}

export function bannerStep(state: BannerState, zone: ClientZone | null, _nowMs: number, opts?: { fresh?: boolean }): string | null {
  const name = zone?.name ?? null;
  if (name === state.current && !opts?.fresh) return null;
  state.current = name;
  if (!zone) return null;
  return zone.text || zone.name;
}

/** The gain of zone music: the music slider (0 to 100) squared, as the ear hears it; silent when muted or in a cutscene. */
/** How much rain shows, 0 to 1, where a blizzard shows `blizzard` (0 to 1): in a snow zone what falls is the blizzard's snow. */
export function rainUnderBlizzard(rain: number, blizzard: number): number {
  const shown = Number.isFinite(blizzard) ? Math.min(1, Math.max(0, blizzard)) : 0;
  return rain * (1 - shown);
}

export interface StormPresenceStep {
  /** How much of the storm shows now, 0 to 1. */
  presence: number;
  /** Whether the player is in one of the storm's zones. */
  inside: boolean;
  /** Whether the weather calls for the storm, now and the frame before. */
  wanted: boolean;
  wasWanted: boolean;
  /** The first look at the zones since the storm was last drawn (login, a map change, out of a house). */
  fresh: boolean;
  /** How far it fades this frame, 0 to 1. */
  step: number;
}

/** How much of a zone storm shows after this frame: it fades as the player walks in or out, or as the weather leaves it; arriving, or the weather turning to it, shows it as it is at once. */
export function stormPresence(s: StormPresenceStep): number {
  const target = s.wanted && s.inside ? 1 : 0;
  if (s.wanted && (s.fresh || !s.wasWanted)) return target;
  return target > s.presence ? Math.min(target, s.presence + s.step) : Math.max(target, s.presence - s.step);
}

export function musicLevel(slider: number, muted: boolean, cutscene: boolean): number {
  if (muted || cutscene) return 0;
  const s = Math.max(0, Math.min(100, Number(slider) || 0)) / 100;
  return s * s;
}

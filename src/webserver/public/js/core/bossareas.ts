// The ground a creature's ability marks: drawn on the floor while it is cast, so players can get off it (or into it), with
// a flash where it lands and the embers of ground that goes on burning. What is hit is decided by the server
// (engine: systems/creatures/areas.ts); this draws the same shapes. Sizes and places are in map px, a cone's width in degrees.

import type { GroundEffect } from "./effectparticles.js";
import { spellParticles } from "./particleregistry.js";

export interface Area { shape: string; x: number; y: number; angle: number; size: number; width: number; follows?: string | null }
export interface MarkedCast { areas: Area[]; startedAt: number; endsAt: number; particles?: any[] }
type Point = { x: number; y: number };

/** The feet of whoever stands at a position are this far under it: the marks lie there. */
const FEET = 8;
const FLASH_MS = 380;
/** Fill and rim, as r, g, b: what hurts, what is shared by standing in it, what burns on. */
const HURTS = "226, 52, 26", SHARED = "86, 168, 255", EMBERS = "255, 118, 36";

/** How far the glow of a blast that walls shelter from reaches at most. */
const GLOW = 88;

/** A blast that hits everyone its caster sees marks no ground: what it reaches is for the players to work out from the walls
 *  and pillars. It only glows around its caster, without an edge, brighter as it is about to go off. */
function glow(ctx: CanvasRenderingContext2D, area: Area, x: number, y: number, color: string, strength: number, grown = 1): void {
  const radius = Math.min(area.size, GLOW) * grown;
  if (!(radius > 0)) return;
  const soft = ctx.createRadialGradient(x, y + FEET, 0, x, y + FEET, radius);
  soft.addColorStop(0, `rgba(${color}, ${strength})`);
  soft.addColorStop(1, `rgba(${color}, 0)`);
  ctx.beginPath();
  ctx.arc(x, y + FEET, radius, 0, Math.PI * 2);
  ctx.fillStyle = soft;
  ctx.fill();
}

/** Lays the shape's path at `grown` (0 to 1) of its size. A ring closes in from its rim; everything else spreads from where it starts. */
function trace(ctx: CanvasRenderingContext2D, area: Area, x: number, y: number, angle: number, grown = 1): void {
  const y0 = y + FEET, size = area.size * grown;
  ctx.beginPath();
  if (area.shape === "ring") {
    ctx.arc(x, y0, area.size, 0, Math.PI * 2);
    const hole = area.size - (area.size - area.width) * grown;
    ctx.moveTo(x + hole, y0);
    ctx.arc(x, y0, hole, 0, Math.PI * 2, true);
  } else if (area.shape === "cone") {
    const half = ((area.width / 2) * Math.PI) / 180;
    if (area.width < 360) ctx.moveTo(x, y0);
    ctx.arc(x, y0, size, angle - half, angle + half);
    ctx.closePath();
  } else if (area.shape === "line") {
    const cx = Math.cos(angle), cy = Math.sin(angle), w = area.width / 2;
    ctx.moveTo(x - cy * w, y0 + cx * w);
    ctx.lineTo(x - cy * w + cx * size, y0 + cx * w + cy * size);
    ctx.lineTo(x + cy * w + cx * size, y0 - cx * w + cy * size);
    ctx.lineTo(x + cy * w, y0 - cx * w);
    ctx.closePath();
  } else ctx.arc(x, y0, size, 0, Math.PI * 2);
}

interface Flash { area: Area; x: number; y: number; angle: number; at: number; key: string; particles: any[]; place?: () => Point }
let flashes: Flash[] = [];
let lastFlash = 0;
interface Ground { creature: number; area: Area; endsAt: number; particles: any[]; place: () => Point }
const burning = new Map<string, Ground>();

/** Where a mark is now: with the player it follows, while they are in sight. A cone or a line that follows turns to them. */
function placed(area: Area, whereIs: (id: string) => Point | null): { x: number; y: number; angle: number } {
  const p = area.follows ? whereIs(area.follows) : null;
  if (!p) return area;
  return area.shape === "cone" || area.shape === "line" ? { x: area.x, y: area.y, angle: Math.atan2(p.y - area.y, p.x - area.x) } : { x: p.x, y: p.y, angle: area.angle };
}

/** A cast with marked ground went off: it flashes where it landed. */
export function landed(cast: MarkedCast, whereIs: (id: string) => Point | null, now = performance.now()): void {
  for (const area of cast.areas) flashes.push({ area, ...placed(area, whereIs), at: now, key: `landed:${++lastFlash}`, particles: cast.particles ?? [] });
}

/** The server said ground burns, still burns, or went out. */
export function applyGround(data: any, now = performance.now()): void {
  const key = `${data?.id}:${data?.ground}`;
  if (data?.over) burning.delete(key);
  else if (Number.isFinite(data?.x) && Number.isFinite(data?.y) && data.size > 0) {
    // (kept from the first time it is told, so its outline is worked out once)
    const held = burning.get(key), area = held?.area ?? { shape: data.shape, x: data.x, y: data.y, angle: data.angle || 0, size: data.size, width: data.width || 0 };
    burning.set(key, { creature: data.id, area, particles: held?.particles ?? spellParticles(data.particles), place: held?.place ?? (() => within(area, area.angle)), endsAt: now + (Number(data.leftMs) || 0) });
  }
}

/** A place inside the shape, from where it starts, any as likely as another. */
export function within(area: Area, angle: number, random = Math.random): Point {
  if (area.shape === "line") {
    const along = random() * area.size, across = (random() - 0.5) * area.width;
    return { x: Math.cos(angle) * along - Math.sin(angle) * across, y: FEET + Math.sin(angle) * along + Math.cos(angle) * across };
  }
  const size = area.shape === "sight" ? Math.min(area.size, GLOW) : area.size, hole = area.shape === "ring" ? area.width : 0;
  const out = Math.sqrt(hole * hole + random() * (size * size - hole * hole));
  const turn = area.shape === "cone" ? angle + (random() - 0.5) * (area.width * Math.PI) / 180 : random() * Math.PI * 2;
  return { x: Math.cos(turn) * out, y: FEET + Math.sin(turn) * out };
}

/** How much ground the shape covers, in px^2. */
export function covers(area: Area): number {
  if (area.shape === "line") return area.size * area.width;
  if (area.shape === "cone") return Math.PI * area.size * area.size * (Math.min(360, area.width) / 360);
  if (area.shape === "ring") return Math.PI * Math.max(0, area.size * area.size - area.width * area.width);
  const size = area.shape === "sight" ? Math.min(area.size, GLOW) : area.size;
  return Math.PI * size * size;
}

/** The ground that gives off particles of its spell now: what burns, and what was just hit. */
export function groundWithParticles(now = performance.now()): GroundEffect[] {
  const out: GroundEffect[] = [];
  for (const [key, g] of burning) if (now <= g.endsAt) out.push({ key, x: g.area.x, y: g.area.y, covers: covers(g.area), place: g.place, particles: g.particles });
  for (const f of flashes) {
    if (now - f.at < FLASH_MS) out.push({ key: f.key, x: f.x, y: f.y, covers: covers(f.area), place: (f.place ??= () => within(f.area, f.angle)), particles: f.particles });
  }
  return out;
}

/** Whether any ground is marked, burning or flashing. */
export function anyAreas(casts: MarkedCast[]): boolean {
  return casts.length > 0 || burning.size > 0 || flashes.length > 0;
}

export function clearAreas(): void {
  flashes = [];
  burning.clear();
  smoldering.clear();
}

type Marker = { mark(kind: "disc" | "cone" | "lane", x: number, y: number, angle: number, long: number, across: number, shape: number, state: number, seconds: number, red: number, green: number, blue: number): boolean };

/** One mark. `state`: 0 to 1 how far the cast is, 1 to 2 how long ago it landed, below 0 how strongly it burns on (glworld/batch.ts). */
function drawMark(ctx: CanvasRenderingContext2D, area: Area, x: number, y: number, angle: number, state: number, now: number, color: string): void {
  const card = ctx as Partial<Marker>;
  if (card.mark) {
    const [r, g, b] = color.split(",").map(Number) as [number, number, number], seconds = (now / 1000) % 4096, whole = area.shape !== "cone" || area.width >= 360;
    const kind = area.shape === "line" ? "lane" : whole ? "disc" : "cone", shape = area.shape === "ring" ? area.width : kind === "cone" ? (area.width * Math.PI) / 360 : 0;
    if (card.mark(kind, x, y + FEET, kind === "disc" ? 0 : angle, area.size, area.width, shape, state, seconds, r, g, b)) return;
  }
  paintMark(ctx, area, x, y, angle, state, color);
}

/** The same more plainly, for a canvas (?renderer=desktop): a clear middle, a border that glows inward, and the line that sweeps over it. */
function paintMark(ctx: CanvasRenderingContext2D, area: Area, x: number, y: number, angle: number, state: number, color: string): void {
  const [r, g, b] = color.split(",").map(Number) as [number, number, number], hot = [r, g, b].map((c) => Math.round(255 * (1 - (1 - Math.min(0.985, c / 255)) ** 3))).join(", ");
  ctx.save();
  trace(ctx, area, x, y, angle);
  if (state < 0) {
    ctx.fillStyle = `rgba(${color}, ${-0.5 * state})`;
    ctx.fill();
    ctx.restore();
    return;
  }
  if (state > 1) {
    ctx.fillStyle = `rgba(${hot}, ${0.7 * (2 - state)})`;
    ctx.fill();
    ctx.restore();
    return;
  }
  ctx.fillStyle = `rgba(${color}, 0.14)`;
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (const [wide, much] of [[26, 0.14], [16, 0.18], [8, 0.25]] as const) {
    ctx.lineWidth = wide;
    ctx.strokeStyle = `rgba(${color}, ${much})`;
    ctx.stroke();
  }
  if (state > 0) {
    trace(ctx, area, x, y, angle, state);
    ctx.fillStyle = `rgba(${color}, 0.12)`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(${hot}, 0.8)`;
    ctx.stroke();
    trace(ctx, area, x, y, angle);
  }
  ctx.restore();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = `rgba(${hot}, 0.95)`;
  ctx.stroke();
  ctx.restore();
}

export function drawAreas(ctx: CanvasRenderingContext2D, casts: Iterable<MarkedCast>, whereIs: (id: string) => Point | null, now = performance.now()): void {
  ctx.save();
  for (const [key, ground] of burning) {
    // (a little longer than told: the word that it is out may be on its way)
    if (now > ground.endsAt + 400) { burning.delete(key); continue; }
    const { area } = ground, fade = Math.min(1, Math.max(0, ground.endsAt - now) / 500);
    if (fade <= 0) continue;
    if (area.shape === "sight") { glow(ctx, area, area.x, area.y, EMBERS, (0.3 + 0.05 * (1 + Math.sin(now / 170 + area.x))) * fade); continue; }
    drawMark(ctx, area, area.x, area.y, area.angle, -fade, now, EMBERS);
  }
  for (const cast of casts) {
    const total = Math.max(1, cast.endsAt - cast.startedAt), done = Math.min(1, Math.max(0, (now - cast.startedAt) / total));
    for (const area of cast.areas) {
      const { x, y, angle } = placed(area, whereIs);
      if (area.shape === "sight") glow(ctx, area, x, y, HURTS, 0.25 + 0.35 * done, 0.4 + 0.6 * done);
      else drawMark(ctx, area, x, y, angle, done, now, area.shape === "share" ? SHARED : HURTS);
    }
  }
  flashes = flashes.filter((flash) => now - flash.at < FLASH_MS);
  for (const { area, x, y, angle, at } of flashes) {
    const past = Math.max(0.001, (now - at) / FLASH_MS);
    if (area.shape === "sight") glow(ctx, area, x, y, "255, 196, 120", 0.7 * (1 - past));
    else drawMark(ctx, area, x, y, angle, 1 + past, now, area.shape === "share" ? SHARED : HURTS);
  }
  ctx.restore();
}

/** Ground that smolders under a spell, and how far it has caught (0 to 1). */
const smoldering = new Map<string, { area: Area; color: string; strong: number }>();
let smolderedAt = 0;

/** Ground under a spell that smolders: a disc `radius` large, or as much of it as a block `solid` wide covers. Told each frame while it lies there. */
export function smolderAt(key: string, x: number, y: number, radius: number, solid: number, color: readonly [number, number, number]): void {
  const held = smoldering.get(key), area: Area = solid ? { shape: "line", x: x - solid / 2, y: y - FEET, angle: 0, size: solid, width: solid / 2 } : { shape: "circle", x, y: y - FEET, angle: 0, size: radius, width: 0 };
  smoldering.set(key, { area, color: color.join(","), strong: Math.max(0.01, held?.strong ?? 0) });
  told.add(key);
}
const told = new Set<string>();

/** Draws it. It catches in a moment, and goes out in one when it was not told again. */
export function drawSmoldering(ctx: CanvasRenderingContext2D, now: number): void {
  const took = Math.min(100, Math.max(0, now - smolderedAt));
  smolderedAt = now;
  for (const [key, s] of smoldering) {
    s.strong = told.has(key) ? Math.min(1, s.strong + took / 200) : s.strong - took / 350;
    if (s.strong > 0) drawMark(ctx, s.area, s.area.x, s.area.y, 0, -s.strong, now, s.color);
    else smoldering.delete(key);
  }
  told.clear();
}
export const anySmoldering = (): boolean => smoldering.size > 0;

/** Shows what a boss's ability asks of the players while it is cast, under where a zone's name comes up. */
export function showWarning(text: string, ms: number, color = ""): void {
  let el = document.getElementById("boss-warning");
  if (!el) {
    el = document.createElement("div");
    el.id = "boss-warning";
    el.className = "ui";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.color = color;
  el.classList.add("shown");
  clearTimeout(hide);
  hide = setTimeout(hideWarning, ms);
}
let hide: ReturnType<typeof setTimeout> | undefined;
export function hideWarning(): void {
  document.getElementById("boss-warning")?.classList.remove("shown");
}

// NPCs that walk a set path (the server's systems/npcwalk.ts, worked out the same way). Where one is follows from the
// server's clock and the anchor the server last sent: how far into its loop it was, and from when it walks on (it stands
// before then, facing the player who talked to it). A point may be on another map: the NPC steps straight to it, as
// through a door, and is not on this map until its path comes back. A path may have a night: the NPC then lives by a
// routine (npcroutine.ts), on this path by day and on that one by night.

import { keepsRoutine, routineAt, routineClock, type RoutineHours, type RoutineTimes } from "./npcroutine.ts";

export interface WalkPoint { x: number; y: number; wait: number; map?: string }
/** `night`: where the night is spent, and the way there from the path's first point. `face`: the way it faces where a path is one point. */
export interface Walk { speed: number; points: WalkPoint[]; face?: string; night?: { way: WalkPoint[]; points: WalkPoint[]; face?: string } }
export interface WalkAnchor { progress: number; at: number; face?: string }
/** `map` is the map it is on, named only for a path that goes to more than one. */
export interface WalkPose { x: number; y: number; direction: string; moving: boolean; map?: string }

/** A map's name as names are compared: without the ending its file has, in small letters. */
export const mapKey = (map: unknown): string => String(map ?? "").replace(".json", "").trim().toLowerCase();
const sameMap = (a: WalkPoint, b: WalkPoint): boolean => mapKey(a.map) === mapKey(b.map);

const DIRECTIONS = ["right", "downright", "down", "downleft", "left", "upleft", "up", "upright"];

export function directionOf(dx: number, dy: number, otherwise = "down"): string {
  if (dx === 0 && dy === 0) return otherwise;
  const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return DIRECTIONS[(sector + 8) % 8];
}

/**
 * The path as the server sent it, or null for one it cannot walk. `home` is the NPC's own map: the map of the points of a
 * path that goes to others too, where they do not name one.
 */
export function walkOf(walk: any, home?: unknown): Walk | null {
  const speed = Number(walk?.speed);
  if (!(speed > 0) || !Array.isArray(walk?.points)) return null;
  const read = (raw: any): WalkPoint[] => (Array.isArray(raw) ? raw : [])
    .map((p: any) => ({ x: Number(p?.x), y: Number(p?.y), wait: Math.max(0, Number(p?.wait) || 0), ...(p?.map ? { map: String(p.map) } : {}) }))
    .filter((p: WalkPoint) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const face = (raw: any) => (DIRECTIONS.includes(raw?.face) ? { face: String(raw.face) } : {});
  const points = read(walk.points), nights = read(walk.night?.points), way = read(walk.night?.way);
  const all = [...points, ...way, ...nights];
  if (all.some((p) => p.map)) for (const p of all) p.map ??= String(home ?? "");
  if (nights.length > 0 && points.length > 0) return { speed, points, ...face(walk), night: { way, points: nights, ...face(walk.night) } };
  return points.length >= 2 ? { speed, points } : null;
}

/** When NPCs with a routine begin their day and their night (GAME_SETTINGS). Until the server says, they keep to their day path. */
let hours: RoutineHours | null = null;
export function setNpcHours(raw: any): void {
  const [day, night, spread, utcOffset] = [raw?.day, raw?.night, raw?.spread, raw?.utcOffset].map(Number) as [number, number, number, number];
  if ([day, night, spread, utcOffset].every(Number.isFinite)) hours = { day, night, spread, utcOffset };
}

const legMs = (walk: Walk, i: number): number => {
  const a = walk.points[i], b = walk.points[(i + 1) % walk.points.length];
  // Through a door: at once.
  if (!sameMap(a, b)) return 0;
  return (Math.hypot(b.x - a.x, b.y - a.y) / walk.speed) * 1000;
};

export function cycleMs(walk: Walk): number {
  let total = 0;
  for (let i = 0; i < walk.points.length; i++) total += walk.points[i].wait + legMs(walk, i);
  return total;
}

/** The way an NPC faces while it waits at point i: the way it came, or, just through a door, the way it goes on. */
function facingAt(walk: Walk, i: number): string {
  const n = walk.points.length, at = walk.points[i], before = walk.points[(i - 1 + n) % n], next = walk.points[(i + 1) % n];
  if (sameMap(before, at)) return directionOf(at.x - before.x, at.y - before.y);
  return sameMap(at, next) ? directionOf(next.x - at.x, next.y - at.y) : "down";
}

const onMap = (p: WalkPoint): { map?: string } => (p.map ? { map: p.map } : {});

export function walkPose(walk: Walk, progress: number): WalkPose {
  const n = walk.points.length;
  // One point: it stands there.
  if (n === 1) return { x: walk.points[0].x, y: walk.points[0].y, direction: walk.face ?? "down", moving: false, ...onMap(walk.points[0]) };
  const cycle = cycleMs(walk);
  let t = cycle > 0 ? ((progress % cycle) + cycle) % cycle : 0;
  for (let i = 0; i < n; i++) {
    const a = walk.points[i], b = walk.points[(i + 1) % n];
    if (t < a.wait) return { x: a.x, y: a.y, direction: facingAt(walk, i), moving: false, ...onMap(a) };
    t -= a.wait;
    const leg = legMs(walk, i);
    if (t < leg) {
      const f = leg > 0 ? t / leg : 1;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, direction: directionOf(b.x - a.x, b.y - a.y), moving: true, ...onMap(a) };
    }
    t -= leg;
  }
  const first = walk.points[0];
  return { x: first.x, y: first.y, direction: facingAt(walk, 0), moving: false, ...onMap(first) };
}

/** A path walked once from its first point to its last (the way home, or back out), `t` ms into it. */
function wayPose(way: Walk, t: number): WalkPose {
  const last = way.points.length - 1;
  for (let i = 0; i < last; i++) {
    const a = way.points[i], b = way.points[i + 1], wait = i > 0 ? a.wait : 0, leg = legMs(way, i);
    if (t < wait) return { x: a.x, y: a.y, direction: facingAt(way, i), moving: false, ...onMap(a) };
    t -= wait;
    if (t < leg) return { x: a.x + (b.x - a.x) * (t / leg), y: a.y + (b.y - a.y) * (t / leg), direction: directionOf(b.x - a.x, b.y - a.y), moving: true, ...onMap(a) };
    t -= leg;
  }
  const end = way.points[last];
  return { x: end.x, y: end.y, direction: facingAt(way, last), moving: false, ...onMap(end) };
}

/** The four paths of a routine, and what each takes, worked out once per path. */
interface Routine { paths: Record<"day" | "home" | "night" | "out", Walk>; times: RoutineTimes }
const routines = new WeakMap<Walk, Routine>();
function routineOf(walk: Walk): Routine {
  let held = routines.get(walk);
  if (!held) {
    const night = walk.night!, speed = walk.speed, way = [walk.points[0], ...night.way, night.points[0]];
    const paths = { day: walk, home: { speed, points: way }, night: { ...night, speed }, out: { speed, points: [...way].reverse() } };
    const round = (path: Walk) => (path.points.length > 1 ? cycleMs(path) : 0);
    // The way is walked once: without the leg back from its end, or the waits at both ends.
    let takes = 0;
    for (let i = 0; i < way.length - 1; i++) takes += legMs(paths.home, i);
    held = { paths, times: { day: round(walk), night: round(paths.night), way: takes + night.way.reduce((total, p) => total + p.wait, 0) } };
    routines.set(walk, held);
  }
  return held;
}

/** Where an NPC with a routine is at `now`: which of its paths it is on, and where on it. */
function routinePose(walk: Walk, id: number, anchor: WalkAnchor, now: number, keeps: RoutineHours): WalkPose {
  const { paths, times } = routineOf(walk), spot = routineAt(id, times, keeps, routineClock(id, times, keeps, anchor, now));
  if (spot.part === "home" || spot.part === "out") return wayPose(paths[spot.part], spot.progress);
  // Waiting for its round to begin it stands at the first point.
  const pose = walkPose(paths[spot.part], spot.progress);
  return spot.resting ? { ...pose, moving: false } : pose;
}

/**
 * Where an NPC on a path is at `now` (the server's clock), with the anchor it was last sent (none: it walks with the
 * clock). `id` is the NPC's: one with a routine keeps its own time by it.
 */
export function poseAt(walk: Walk, anchor: WalkAnchor | null | undefined, now: number, id: unknown = 0): WalkPose {
  const a = anchor && Number.isFinite(anchor.progress) && Number.isFinite(anchor.at) ? anchor : { progress: 0, at: 0 };
  const pose = walk.night && keepsRoutine(hours)
    ? routinePose(walk, Number(id), a, now, hours)
    : walkPose(walk, a.progress + Math.max(0, now - a.at));
  return now < a.at ? { ...pose, direction: a.face ?? pose.direction, moving: false } : pose;
}

/** Whether an NPC in this pose is on another map than the one named: through a door, not to be seen here. */
export const isAway = (pose: WalkPose, map: unknown): boolean => !!pose.map && mapKey(pose.map) !== mapKey(map);

/** Of two anchors of an NPC the later one: each stop is told with a later time than the one before. */
export const latestAnchor = (a: WalkAnchor | null | undefined, b: WalkAnchor | null | undefined): WalkAnchor | null =>
  a && b ? (b.at > a.at ? b : a) : a ?? b ?? null;

/** The pose an NPC on a path takes: walk_ while it walks, idle_ while it stands. */
export const animationOf = (pose: WalkPose): string => `${pose.moving ? "walk" : "idle"}_${pose.direction}`;

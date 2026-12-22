// NPCs that walk a set path (the server's systems/npcwalk.ts, worked out the same way). Where one is follows from the
// server's clock and the anchor the server last sent: how far into its loop it was, and from when it walks on (it stands
// before then, facing the player who talked to it).

export interface WalkPoint { x: number; y: number; wait: number }
export interface Walk { speed: number; points: WalkPoint[] }
export interface WalkAnchor { progress: number; at: number; face?: string }
export interface WalkPose { x: number; y: number; direction: string; moving: boolean }

const DIRECTIONS = ["right", "downright", "down", "downleft", "left", "upleft", "up", "upright"];

export function directionOf(dx: number, dy: number, otherwise = "down"): string {
  if (dx === 0 && dy === 0) return otherwise;
  const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return DIRECTIONS[(sector + 8) % 8];
}

/** The path as the server sent it, or null for one it cannot walk. */
export function walkOf(walk: any): Walk | null {
  const speed = Number(walk?.speed);
  if (!(speed > 0) || !Array.isArray(walk?.points)) return null;
  const points: WalkPoint[] = walk.points
    .map((p: any) => ({ x: Number(p?.x), y: Number(p?.y), wait: Math.max(0, Number(p?.wait) || 0) }))
    .filter((p: WalkPoint) => Number.isFinite(p.x) && Number.isFinite(p.y));
  return points.length >= 2 ? { speed, points } : null;
}

const legMs = (walk: Walk, i: number): number => {
  const a = walk.points[i], b = walk.points[(i + 1) % walk.points.length];
  return (Math.hypot(b.x - a.x, b.y - a.y) / walk.speed) * 1000;
};

export function cycleMs(walk: Walk): number {
  let total = 0;
  for (let i = 0; i < walk.points.length; i++) total += walk.points[i].wait + legMs(walk, i);
  return total;
}

export function walkPose(walk: Walk, progress: number): WalkPose {
  const n = walk.points.length, cycle = cycleMs(walk);
  let t = cycle > 0 ? ((progress % cycle) + cycle) % cycle : 0;
  for (let i = 0; i < n; i++) {
    const a = walk.points[i], b = walk.points[(i + 1) % n], before = walk.points[(i - 1 + n) % n];
    if (t < a.wait) return { x: a.x, y: a.y, direction: directionOf(a.x - before.x, a.y - before.y), moving: false };
    t -= a.wait;
    const leg = legMs(walk, i);
    if (t < leg) {
      const f = leg > 0 ? t / leg : 1;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, direction: directionOf(b.x - a.x, b.y - a.y), moving: true };
    }
    t -= leg;
  }
  const first = walk.points[0], last = walk.points[n - 1];
  return { x: first.x, y: first.y, direction: directionOf(first.x - last.x, first.y - last.y), moving: false };
}

/** Where an NPC on a path is at `now` (the server's clock), with the anchor it was last sent (none: it walks with the clock). */
export function poseAt(walk: Walk, anchor: WalkAnchor | null | undefined, now: number): WalkPose {
  const a = anchor && Number.isFinite(anchor.progress) && Number.isFinite(anchor.at) ? anchor : { progress: 0, at: 0 };
  const pose = walkPose(walk, a.progress + Math.max(0, now - a.at));
  return now < a.at ? { ...pose, direction: a.face ?? pose.direction, moving: false } : pose;
}

/** Of two anchors of an NPC the later one: each stop is told with a later time than the one before. */
export const latestAnchor = (a: WalkAnchor | null | undefined, b: WalkAnchor | null | undefined): WalkAnchor | null =>
  a && b ? (b.at > a.at ? b : a) : a ?? b ?? null;

/** The pose an NPC on a path takes: walk_ while it walks, idle_ while it stands. */
export const animationOf = (pose: WalkPose): string => `${pose.moving ? "walk" : "idle"}_${pose.direction}`;

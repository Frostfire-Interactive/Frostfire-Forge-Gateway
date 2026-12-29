/**
 * How a player an admin drags is drawn: picked up by a hand over the head, swinging and wiggling under it, and dropped with
 * a plop. DRAG_PLAYER_START says a player is held, and is sent again every second or two while they are;
 * DRAG_PLAYER_STOP says they were let go. One not heard of for LEASE_MS is let go here as well, so a lost stop leaves
 * nobody hanging. Only the numbers are here: player.ts draws with them.
 */

/** How long the pick-up takes, the fall, and the squash after it (ms). */
export const RAISE_MS = 220, FALL_MS = 130, SQUASH_MS = 280;
/** A player held is held no longer without a word of it for this long. More than the engine's DRAG_IDLE_MS. */
export const LEASE_MS = 7_000;
/** Swings a second held still and carried fast, the speed that counts as fast (px/s), and how far the body trails behind
 *  a fast hand (degrees). */
const SWAYS = 0.45, WIGGLES = 2.4, FAST = 250, TRAIL_MOST = 28;
/** How soon a carried player starts to wiggle, and calms down once held still (ms). */
const STIR_MS = 90, CALM_MS = 450;

let lift = 14, wiggle = 9, sway = 1.5;
/** How high a dragged player hangs, and how far they swing while carried and while held still (game settings). */
export function setDragLooks(looks: { lift?: unknown; wiggle?: unknown; sway?: unknown } | null | undefined): void {
  const number = (value: unknown, most: number, now: number) => (value !== null && value !== undefined && Number.isFinite(Number(value)) ? Math.min(most, Math.max(0, Number(value))) : now);
  lift = number(looks?.lift, 100, lift);
  wiggle = number(looks?.wiggle, 45, wiggle);
  sway = number(looks?.sway, 45, sway);
}
export const dragLift = (): number => lift;

/** `lift`: px over the ground. `angle`: radians about the hand. `wide`, `tall`: the squash. `hand`: how much of the hand shows, `open` once it let go, `handLift` how high it is. */
export interface CarryPose { lift: number; angle: number; wide: number; tall: number; hand: number; open: boolean; handLift: number }

interface Carry { since: number; heard: number; dropped: number | null; from: number; tilt: number; x: number | null; y: number; t: number; swing: number; stir: number; turn: number }

export class Carries {
  private held = new Map<string, Carry>();

  /** Held (again): a new pick-up, or word that one goes on. */
  start(id: unknown, now: number): void {
    const c = this.held.get(String(id));
    if (c && c.dropped === null) c.heard = now;
    else this.held.set(String(id), { since: now, heard: now, dropped: null, from: 0, tilt: 0, x: null, y: 0, t: now, swing: 0, stir: 0, turn: 0 });
  }

  /** Let go: they fall from where they hang. */
  stop(id: unknown, now: number): void {
    const c = this.held.get(String(id));
    if (!c || c.dropped !== null) return;
    c.from = this.up(c, now);
    c.tilt = this.angle(c, now);
    c.dropped = now;
  }

  has(id: unknown): boolean {
    const c = this.held.get(String(id));
    return !!c && c.dropped === null;
  }

  /** Those held whose drag was not heard of in time: let go now. */
  lapsed(now: number): string[] {
    const out: string[] = [];
    for (const [id, c] of this.held) {
      if (c.dropped === null && now - c.heard > LEASE_MS) out.push(id);
      else if (c.dropped !== null && now - c.dropped > FALL_MS + SQUASH_MS) this.held.delete(id);
    }
    return out;
  }

  /** How high over the ground they hang (px), 0 for one nobody holds. */
  height(id: unknown, now: number): number {
    const c = this.held.get(String(id));
    if (!c) return 0;
    return c.dropped === null ? this.up(c, now) : c.from * Math.max(0, 1 - ((now - c.dropped) / FALL_MS) ** 2);
  }

  private up(c: Carry, now: number): number {
    const t = Math.min(1, Math.max(0, (now - c.since) / RAISE_MS)) - 1;
    // (a little too high at first, then back: a tug)
    return lift * (1 + 2.7 * t * t * t + 1.7 * t * t);
  }

  private angle(c: Carry, now: number): number {
    const s = Math.max(0, now - c.since) / 1000, far = sway + (wiggle - sway) * c.stir;
    const degrees = far * Math.min(1, s * 4) * Math.sin(c.turn * 2 * Math.PI) + c.swing;
    return (degrees * Math.PI) / 180;
  }

  /** How to draw the player drawn at (x, y) now, or null when nobody holds them. */
  pose(id: unknown, x: number, y: number, now: number): CarryPose | null {
    const c = this.held.get(String(id));
    if (!c) return null;
    if (c.dropped === null) {
      const dt = now - c.t;
      if (c.x === null) { c.x = x; c.y = y; c.t = now; }
      else if (dt > 0) {
        // The hand moves on and the legs follow: the faster, the further behind.
        const target = Math.max(-TRAIL_MOST, Math.min(TRAIL_MOST, ((x - c.x) / dt) * 1000 * 0.06));
        c.swing += (target - c.swing) * (1 - Math.exp(-dt / 110));
        // Carried about they wiggle, held still they calm down to a slow sway.
        const stirred = Math.min(1, (Math.hypot(x - c.x, y - c.y) / dt) * 1000 / FAST);
        c.stir += (stirred - c.stir) * (1 - Math.exp(-dt / (stirred > c.stir ? STIR_MS : CALM_MS)));
        c.turn += (dt / 1000) * (SWAYS + (WIGGLES - SWAYS) * c.stir);
        c.x = x;
        c.y = y;
        c.t = now;
      }
      const up = this.up(c, now);
      return { lift: up, angle: this.angle(c, now), wide: 1, tall: 1, hand: Math.min(1, (now - c.since) / 90), open: false, handLift: up };
    }
    const since = now - c.dropped;
    if (since >= FALL_MS + SQUASH_MS) return null;
    const hand = Math.max(0, 1 - since / 220);
    if (since < FALL_MS) {
      const f = since / FALL_MS;
      return { lift: c.from * (1 - f * f), angle: c.tilt * (1 - f), wide: 1, tall: 1, hand, open: true, handLift: c.from };
    }
    // Flat on landing, a little too tall as they come back up, then themselves.
    const s = (since - FALL_MS) / SQUASH_MS;
    const squash = 0.3 * Math.cos(s * 1.5 * Math.PI) * (1 - s) * (lift > 0 ? 1 : 0);
    return { lift: 0, angle: 0, wide: 1 + squash * 0.7, tall: 1 - squash, hand, open: true, handLift: c.from };
  }
}

export const carries = new Carries();

/** How long a carried player takes to catch up with the point they are carried to (ms): others see the points of a
 *  drag 20 times a second, the admin who drags has the mouse itself. */
export const FOLLOW_MS = 110, FOLLOW_OWN_MS = 35;
/** How fast what is left of the way is eased out once they are let go (ms). */
const SETTLE_MS = 70;

/**
 * Where a carried player is drawn: they glide after the hand, over any distance. A step of a drag may be hundreds of
 * pixels, which anywhere else is a teleport and shown at once. A spring without overshoot, so the points it is given
 * are not seen as steps.
 */
export class Glide {
  private kept = new Map<string, { x: number; y: number; vx: number; vy: number; t: number; dx: number; dy: number; loose: boolean }>();

  /** The point to draw at while held: from `from` (where they are drawn) towards `to`. */
  follow(id: unknown, from: { x: number; y: number }, to: { x: number; y: number }, now: number, lagMs = FOLLOW_MS): { x: number; y: number } {
    const key = String(id);
    let g = this.kept.get(key);
    // (back in view after a while: from where they are now)
    if (!g || g.loose || now - g.t > 1_000) this.kept.set(key, g = { x: from.x, y: from.y, vx: 0, vy: 0, t: now, dx: 0, dy: 0, loose: false });
    const dt = Math.min(0.1, Math.max(0, (now - g.t) / 1000)), rate = 2000 / lagMs, fade = Math.exp(-rate * dt);
    g.t = now;
    const step = (at: number, speed: number, goal: number): [number, number] => {
      const off = at - goal, push = (speed + rate * off) * dt;
      return [goal + (off + push) * fade, (speed - rate * push) * fade];
    };
    [g.x, g.vx] = step(g.x, g.vx, to.x);
    [g.y, g.vy] = step(g.y, g.vy, to.y);
    return { x: g.x, y: g.y };
  }

  /** The point to draw at once let go: what is left to `at` is eased out. Null when there is nothing left to ease. */
  settle(id: unknown, at: { x: number; y: number }, now: number): { x: number; y: number } | null {
    const g = this.kept.get(String(id));
    if (!g) return null;
    if (!g.loose) Object.assign(g, { loose: true, dx: g.x - at.x, dy: g.y - at.y, t: now });
    const left = Math.exp(-(now - g.t) / SETTLE_MS);
    if (Math.hypot(g.dx, g.dy) * left < 0.5) { this.kept.delete(String(id)); return null; }
    return { x: at.x + g.dx * left, y: at.y + g.dy * left };
  }
}

export const glide = new Glide();

/**
 * The browser's own grab cursors, closed and open, for those who do not hold the mouse. From the Chromium project
 * (ui/resources/cursors), Copyright The Chromium Authors, BSD 3-Clause license.
 */
export const GRABBING_HAND = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAA4AAAAOCAYAAAAfSC3RAAAAzElEQVR42o1SsQqDMBB9kQ4tHdStbjq4+wn5lPyZn2S3DkFaXApdkkFohsLrUm3UiD545Ah39x53B6yDPwYRhZKllLSOsI5+A64V0jqi73uUZTl+SikxaxJUxOdwhtY6aK+qKoTs0zou2DTN+CqlaB0ntqmUYtu2weI5ATACQGMM8jxHHMfYAt92aTHLLptqdV0TAMUwzb1IjgIARAQA99t1V5F5PsZYDHaNMRCnZJeav0eRpulutcUBvLrw4l+dRlEUvsN/4N3qGia5X7C9vr8EatscAAAAAElFTkSuQmCC";
export const GRAB_HAND = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABIAAAASCAYAAABWzo5XAAABTUlEQVR42pVUsWrDMBQ8hQwNBSfZmi1eDN2UP/CneMnesUOg+QN9QcgvdMzWBgwdlS0QY1S6FLpIQ6AeCtehjbCT2HEeCJ4k7nT39CSgXfB/1EanBZCuIIwxCIKAbUg9ibWWWmsPcgXpChIAlVI+L4O6dWzhvcRsNkOappX1OI7bW1ssFgCAKIrOHnBN7egKcrfbMY7jirVDLqWkUorGmEYyuoLc7/ecTqcefExqrfV5p0nWT/cWWZad3ZNSQvQG0G+vlWKXpYky4Hn14nOlFADAbDeQ8q9W6/W6et2uIOfzOQEwSRLmee5tNI2DiIq1h8cnWGsxHo/R7/cvN9y3O9+E5ZNGo7uLapbLpVdUrge11sd90hiDG+E5ytbEZDKB2W5akdjP98pc1Lw1iN6gtZq6JyKGw+FVapq+EXx9ZLXrYRieuBEXPrO6OMH9AiDaFlSREGvgAAAAAElFTkSuQmCC";

/** From a player's position up to where the hand holds them (px), when their head cannot be read. */
const HEAD_UP = 20;
/** The hand's middle is this far over the top of the head: the fingers are on it. */
export const HAND_OVER = 2;
const tops = new WeakMap<object, number>();
/** The first row of a picture with something in it. */
function topRow(image: HTMLImageElement): number {
  let row = tops.get(image);
  if (row !== undefined) return row;
  row = 0;
  const canvas = document.createElement("canvas"), width = canvas.width = image.naturalWidth, height = canvas.height = image.naturalHeight;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (g) {
    g.drawImage(image, 0, 0);
    const seen = g.getImageData(0, 0, width, height).data, first = seen.findIndex((value, i) => i % 4 === 3 && value > 100);
    if (first >= 0) row = Math.floor(first / 4 / width);
  }
  tops.set(image, row);
  return row;
}

/** From a player's position up to where the hand holds them (px): over the head as drawn, which a mount raises. */
export function headUpOf(head: { frames: any[]; currentFrame: number } | null | undefined): number {
  const frame = head?.frames?.[head.currentFrame], image = frame?.imageElement;
  if (!image?.complete || !image.naturalWidth) return HEAD_UP;
  return Math.round(frame.height / 2 - (frame.offset?.y || 0) - topRow(image) * (frame.height / image.naturalHeight)) + HAND_OVER;
}

const hands = new Map<string, HTMLImageElement>();
/** Draws the hand that holds someone with its fingers at (x, y), in whole world pixels. */
export function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, pose: Pick<CarryPose, "hand" | "open">): void {
  const source = pose.open ? GRAB_HAND : GRABBING_HAND;
  let image = hands.get(source);
  if (!image) { image = new Image(); image.src = source; hands.set(source, image); }
  if (!image.complete || !image.naturalWidth) return;
  ctx.save();
  ctx.globalAlpha *= pose.hand;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, Math.round(x - image.naturalWidth / 2), Math.round(y - image.naturalHeight / 2));
  ctx.restore();
}

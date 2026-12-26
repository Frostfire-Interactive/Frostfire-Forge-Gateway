import { blockedAt, slideTo, speedMultiplierOf, walkSpeedPxS, type WalkMap } from "./handoffwalk.ts";
import { TELEPORT_PX, getTickMs } from "./movementsmoothing.ts";
import { chestBlocksStep, type Point as ChestPoint } from "./chestblock.ts";

/**
 * The local player's walk, played at once (client-side prediction). A walk input is numbered and walked here the
 * moment the key goes down; the engine walks the same input when it arrives and now and then answers with where it has
 * the player, the input it last applied and how long it has walked it since (socket/selfecho.ts in the engine). That
 * point is compared with where this walk was the same time after the input was sent: the network delay cancels out, so
 * no clock has to agree. A small difference is the engine's tick (it steps whole ticks, this walks smoothly) and is
 * left; a larger one is folded into the walk here and eased out on screen; a jump (a teleport) is taken at once.
 */

/** The engine blends a turn over this long (handlers/movement.ts DIRECTION_TRANSITION_TIME): the walk here does too. */
export const TURN_BLEND_MS = 50;
/**
 * A difference smaller than this is the engine rounding to whole px; a larger one under the tolerance is a turn the
 * engine took a little earlier or later (the network delay varies): folded in quietly, so many turns never add up to
 * a visible correction.
 */
export const SETTLE_PX = 1.5;
/**
 * The share of such a difference one answer folds in. The engine answers in whole px, on a diagonal rounded on both axes
 * at once, so much of it is that rounding and is gone by the next answer: taken whole, it moved the player to and fro.
 * What is really there is folded in over the next few answers, too little at a time to see. A larger one is folded in
 * faster, up to all of it at the tolerance.
 */
export const FOLD_SHARE = 0.25;

/**
 * How far through the turn the walk was, on average, between `t0` and `t1` (0: the old direction, 1: the new one).
 * The engine steps its ticks the same way (socket/selfecho.ts turnWeight), so a frame and a tick that straddle a turn
 * walk alike.
 */
export function turnWeight(t0: number, t1: number, turnAt: number, blendMs: number = TURN_BLEND_MS): number {
  const p = (t: number) => (blendMs <= 0 ? (t >= turnAt ? 1 : 0) : Math.max(0, Math.min(1, (t - turnAt) / blendMs)));
  if (!(t1 > t0)) return p(t1);
  const area = (t: number) => {
    const s = t - turnAt;
    if (s <= 0) return 0;
    if (blendMs <= 0 || s >= blendMs) return blendMs / 2 + (s - Math.max(0, blendMs));
    return (s * s) / (2 * blendMs);
  };
  return Math.max(0, Math.min(1, (area(t1) - area(t0)) / (t1 - t0)));
}

/** How far back the walk is kept to compare answers with. */
export const HISTORY_MS = 3000;
/** A correction falls to a third on screen in this long. */
export const CORRECTION_EASE_MS = 100;
/** A walk input with no answer for this long is sent again with a new number (answers travel as datagrams). */
export const NO_ANSWER_MS = 1000;
/** The player's box, as the engine tests it (handoffwalk.ts blockedAt). */
const UNITS: Readonly<Record<string, readonly [number, number]>> = {
  up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0],
  upleft: [-1, -1], upright: [1, -1], downleft: [-1, 1], downright: [1, 1],
};

interface Point { t: number; x: number; y: number }

export interface Answer {
  seq: number;
  /** ms the engine has walked input `seq` since it applied it. */
  elapsed: number;
  x: number;
  y: number;
  /** px a second the engine walks the player at; 0 when not said. */
  speed: number;
  /** The engine is not walking input `seq` (the key let go, a wall, a stun, a refused input). */
  stopped: boolean;
}

export type AnswerResult = "kept" | "corrected" | "snapped" | "settled" | "unknown";

export interface PredictedPlayer {
  mounted?: boolean;
  isGhost?: boolean;
  /** An admin with noclip on walks through walls and chests on the engine, and so here. */
  isNoclip?: boolean;
}

/** The px a second the engine walks at before it says: its 30 Hz step is a whole px (tickrate.ts scaledStep). */
export function engineSpeed(player: PredictedPlayer | null | undefined): number {
  return Math.round((walkSpeedPxS() / 30) * speedMultiplierOf(player)) * 30;
}

/** The difference left as the engine's ticking: one and a half ticks of walking, and a px. */
export function tolerancePx(speedPxS: number, tickMs: number = getTickMs()): number {
  return (speedPxS * tickMs * 1.5) / 1000 + 1;
}

export class SelfPredictor {
  /** Whether the walk here is the player's (off in a cluster handoff gap, a cutscene, a map load). */
  active = false;
  x = 0;
  y = 0;
  /** The direction walked (lower case), "" when standing. */
  direction = "";
  /** The engine ended the walk of the newest input while the key is held (a wall, a stun): standing until the next input. */
  halted = false;
  /** Stunned or held (a drag): the engine walks nothing, so neither does the walk here. */
  frozen = false;
  /** The chests on the map, solid as the engine has them (chestblock.ts); set each frame. */
  chests: readonly ChestPoint[] = [];
  /**
   * The engine has answered an input of this walk: it knows the walk is played here. Until then (a new node after a
   * handoff, before it has a numbered input) it sends the player's every step unnumbered, which the walk does not take.
   */
  numbered = false;
  /** Counted corrections, for the live probe. */
  corrections = 0;
  snaps = 0;
  private seq = 0;
  private sent = new Map<number, number>();
  private newest = -1;
  private newestAt: number | null = null;
  private history: Point[] = [];
  private turnFrom = "";
  private turnAt = -Infinity;
  private speed: number | null = null;
  private ease = { x: 0, y: 0, at: 0 };
  private resend = false;
  private lastMovedAt = -Infinity;
  /** Up to when the walk is walked, and the map and player it was last walked with. */
  private walkedAt = 0;
  private map: WalkMap | null | undefined = null;
  private player: PredictedPlayer | null | undefined = null;

  /**
   * Starts the walk here from where the server has the player. `shown`: where the player is drawn now (the walk of a
   * handoff gap, the server's points): a difference from it is eased out, not snapped, unless it is a jump.
   */
  start(x: number, y: number, now: number, shown?: { x: number; y: number } | null): void {
    this.active = true;
    this.numbered = false;
    this.x = x;
    this.y = y;
    this.walkedAt = now;
    this.direction = "";
    this.halted = false;
    this.turnFrom = "";
    this.history = [{ t: now, x, y }];
    const sx = Number(shown?.x);
    const sy = Number(shown?.y);
    const near = Number.isFinite(sx) && Number.isFinite(sy) && Math.hypot(sx - x, sy - y) <= TELEPORT_PX;
    this.ease = near ? { x: sx - x, y: sy - y, at: now } : { x: 0, y: 0, at: now };
    this.sent.clear();
    this.newestAt = null;
    this.resend = false;
  }

  stop(): void {
    this.active = false;
    this.direction = "";
    this.halted = false;
    this.sent.clear();
    this.newestAt = null;
  }

  /** The direction being walked: none while halted. */
  walking(): string {
    return this.halted ? "" : this.direction;
  }

  /** A new held direction ("" for none). Returns the number to send it with. */
  input(direction: string, now: number, player?: PredictedPlayer | null): number {
    const dir = UNITS[direction] ? direction : "";
    // A key goes down or up between two frames: the walk until then is the old one's, and the new one starts here. (The
    // next frame walked the new one from the frame before it: ahead of the engine, which counts from the input, by up
    // to a frame, which every short step was then pulled back by.)
    this.walkTo(now);
    const before = this.walking();
    this.seq = (this.seq + 1) & 0xffff;
    this.sent.set(this.seq, now);
    if (this.sent.size > 512) this.sent.delete(this.sent.keys().next().value!);
    this.newest = this.seq;
    this.newestAt = dir ? now : null;
    this.halted = false;
    this.turnFrom = dir && before && before !== dir ? before : "";
    this.turnAt = now;
    this.direction = dir;
    // The engine walks a predicted walk by the time since the input arrived (handlers/movement.ts, timed steps): from
    // standing it is where this walk is the same time after the input, with no step ahead to start with.
    if (player) this.player = player;
    // A stop stands on a whole px: the point sent with it (moveData), which the engine takes when it is near and open.
    if (!dir && before && this.active) {
      this.x = Math.round(this.x);
      this.y = Math.round(this.y);
      this.keep(now);
    }
    return this.seq;
  }

  /** Whether the newest walk input went unanswered too long: send the walk again (and clears the flag). */
  takeResend(now: number): boolean {
    if (this.newestAt !== null && this.walking() && now - this.newestAt > NO_ANSWER_MS) this.resend = true;
    const resend = this.resend;
    this.resend = false;
    if (resend) this.newestAt = null;
    return resend && this.active;
  }

  /** Walks the frame: the time since the last one, or since an input that came after it. */
  advance(dtMs: number, now: number, map: WalkMap | null | undefined, player?: PredictedPlayer | null): void {
    if (!this.active) return;
    this.map = map;
    this.player = player;
    if (dtMs > 0) this.walkTo(now);
    else this.walkedAt = Math.max(this.walkedAt, now);
    this.keep(now);
  }

  /** Walks the direction held from where the walk is walked up to, until `now`. */
  private walkTo(now: number): void {
    if (!this.active || !(now > this.walkedAt)) return;
    const dir = this.walking();
    if (dir && !this.frozen) {
      // In steps of at most a tick, as the engine steps, so a wall is met where it meets it.
      const tick = getTickMs();
      // (a frame late in a hidden tab still walks what the engine walked meanwhile)
      let left = Math.min(now - this.walkedAt, 5000);
      let t = now - left;
      while (left > 0) {
        const step = Math.min(left, tick);
        t += step;
        this.walk(dir, step, t, this.player);
        left -= step;
      }
    }
    this.walkedAt = now;
    this.keep(now);
  }

  /** Keeps where the walk is now, to compare answers with. */
  private keep(now: number): void {
    const last = this.history[this.history.length - 1];
    if (last && last.t >= now) {
      last.x = this.x;
      last.y = this.y;
      return;
    }
    this.history.push({ t: now, x: this.x, y: this.y });
    while (this.history.length > 2 && this.history[0].t < now - HISTORY_MS) this.history.shift();
  }

  /** What is in the way of a step from `from`: the map's walls and the chests. */
  private blockedFrom(from: { x: number; y: number }): (x: number, y: number) => boolean {
    return (x, y) => blockedAt(this.map ?? null, x, y, from) || (this.chests.length > 0 && chestBlocksStep(this.chests, from, { x: Math.round(x), y: Math.round(y) }));
  }

  private walk(dir: string, dtMs: number, t: number, player?: PredictedPlayer | null): void {
    const unit = UNITS[dir];
    if (!unit) return;
    let ux = unit[0];
    let uy = unit[1];
    if (this.turnFrom && t - dtMs < this.turnAt + TURN_BLEND_MS) {
      const from = UNITS[this.turnFrom]!;
      const p = turnWeight(t - dtMs, t, this.turnAt, TURN_BLEND_MS);
      ux = from[0] + (ux - from[0]) * p;
      uy = from[1] + (uy - from[1]) * p;
    }
    // The engine steps the same px on each axis of a diagonal (not a unit vector).
    const distance = ((this.speed ?? engineSpeed(player)) * dtMs) / 1000;
    const nx = this.x + ux * distance;
    const ny = this.y + uy * distance;
    const from = { x: this.x, y: this.y };
    // With noclip on nothing stops the walk, as on the engine (handlers/movement.ts takeStep).
    if (player?.isNoclip) return this.moveTo(nx, ny, t);
    // Up to a wall and, on a diagonal, along it, as the engine steps (stepslide.ts).
    const to = slideTo(from, nx, ny, this.blockedFrom(from));
    if (to.x !== from.x || to.y !== from.y) this.moveTo(to.x, to.y, t);
  }

  private moveTo(x: number, y: number, t: number): void {
    this.x = x;
    this.y = y;
    this.lastMovedAt = t;
  }

  /** Whether the walk moved the player in the last `withinMs`: a key held into a wall stands. */
  movedWithin(now: number, withinMs: number): boolean {
    return now - this.lastMovedAt <= withinMs;
  }

  /** Where the walk had the player at `t` (between the kept points). */
  at(t: number): { x: number; y: number } | null {
    const h = this.history;
    if (h.length === 0 || t < h[0].t) return null;
    for (let i = h.length - 1; i >= 0; i--) {
      if (h[i].t <= t) {
        const a = h[i];
        const b = h[i + 1];
        if (!b || b.t === a.t) return { x: a.x, y: a.y };
        const f = (t - a.t) / (b.t - a.t);
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      }
    }
    return null;
  }

  /** The engine's answer to input `seq`: checks the walk here against it. */
  answer(a: Answer, now: number, player?: PredictedPlayer | null): AnswerResult {
    if (!this.active) return "unknown";
    this.numbered = true;
    if (a.speed > 0) this.speed = a.speed;
    if (a.seq === this.newest) this.newestAt = null;
    const sentAt = this.sent.get(a.seq);
    // The engine stopped the newest input: stand where it has the player.
    if (a.stopped && a.seq === this.newest) {
      if (this.direction) this.halted = true;
      return this.settle(a.x, a.y, now);
    }
    const t = sentAt === undefined ? null : Math.min(now, sentAt + a.elapsed);
    // (after a long frame the answer can be for a time not walked here yet: walked up to it first, or all that is still
    // to be walked would be taken for a difference, and walked on top of it)
    if (t !== null) this.walkTo(t);
    const then = t === null ? null : this.at(t);
    if (!then) {
      // Not an input of this walk (before a teleport or a restart): only a jump is taken.
      return Math.hypot(a.x - this.x, a.y - this.y) > TELEPORT_PX ? this.place(a.x, a.y, now) : "unknown";
    }
    const ex = a.x - then.x;
    const ey = a.y - then.y;
    const off = Math.hypot(ex, ey);
    if (off <= SETTLE_PX) return "kept";
    const tolerance = tolerancePx(this.speed ?? engineSpeed(player));
    if (off <= tolerance) {
      const share = Math.max(FOLD_SHARE, (off - SETTLE_PX) / (tolerance - SETTLE_PX));
      // Under the tolerance: folded in and eased out, not counted as a correction.
      const { x, y } = this;
      const to = player?.isNoclip
        ? { x: x + ex * share, y: y + ey * share }
        : slideTo({ x, y }, x + ex * share, y + ey * share, this.blockedFrom({ x, y }));
      // (never into a wall the player stands at: the walk along it would be held there)
      this.shift(to.x - x, to.y - y, t!);
      this.addEase(x - to.x, y - to.y, now);
      return "kept";
    }
    this.shift(ex, ey, t!);
    if (off > TELEPORT_PX) {
      this.ease = { x: 0, y: 0, at: now };
      this.snaps++;
      return "snapped";
    }
    this.addEase(-ex, -ey, now);
    this.corrections++;
    return "corrected";
  }

  /** Moves the walk, and the kept points from `from` on, by (dx, dy): the walk since is replayed from the right spot. */
  private shift(dx: number, dy: number, from: number): void {
    this.x += dx;
    this.y += dy;
    // (between two points it is kept as one itself, or the next answer from between them would find a part of the
    // difference still there and take it again)
    const next = this.history.findIndex((p) => p.t >= from), at = this.at(from);
    if (next > 0 && at && this.history[next].t > from) this.history.splice(next, 0, { t: from, ...at });
    for (const p of this.history) {
      if (p.t >= from) {
        p.x += dx;
        p.y += dy;
      }
    }
  }

  /** Stands the player on the engine's point, the difference eased out. */
  private settle(x: number, y: number, now: number): AnswerResult {
    const dx = x - this.x;
    const dy = y - this.y;
    if (dx === 0 && dy === 0) return "kept";
    if (Math.hypot(dx, dy) > TELEPORT_PX) return this.place(x, y, now);
    this.addEase(-dx, -dy, now);
    this.x = x;
    this.y = y;
    this.history = [{ t: now, x, y }];
    return "settled";
  }

  /** A position the server set (a teleport, a warp on the map, a resync): taken, eased when it is near. */
  place(x: number, y: number, now: number): AnswerResult {
    const dx = x - this.x;
    const dy = y - this.y;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return "kept";
    const far = Math.hypot(dx, dy) > TELEPORT_PX;
    if (far) this.ease = { x: 0, y: 0, at: now };
    else this.addEase(-dx, -dy, now);
    this.x = x;
    this.y = y;
    this.history = [{ t: now, x, y }];
    // A walk going on is numbered again from the new spot.
    if (this.walking()) this.resend = true;
    if (far) this.snaps++;
    return far ? "snapped" : "settled";
  }

  private addEase(dx: number, dy: number, now: number): void {
    const left = this.easeLeft(now);
    this.ease = { x: left.x + dx, y: left.y + dy, at: now };
  }

  private easeLeft(now: number): { x: number; y: number } {
    const k = Math.exp(-Math.max(0, now - this.ease.at) / CORRECTION_EASE_MS);
    return { x: this.ease.x * k, y: this.ease.y * k };
  }

  /** Where to draw the player: the walk, with what is left of a correction. */
  drawn(now: number): { x: number; y: number } {
    const left = this.easeLeft(now);
    return { x: this.x + left.x, y: this.y + left.y };
  }
}

/** Whether a stun (an active effect "stun:..." not yet ended), or an effect that holds them to the spot, is on the player, as the engine holds their walk then. */
export function selfStunned(player: { activeEffects?: unknown } | null | undefined, nowMs: number): boolean {
  const effects = player?.activeEffects;
  return Array.isArray(effects) && effects.some((e: any) => ((typeof e?.id === "string" && e.id.startsWith("stun:")) || e?.rooted === true) && Number(e.endTime) > nowMs);
}

/** Whether an effect on the player keeps them from stopping (the engine's "no_stop"): it takes no stop of theirs then. */
export function selfCharging(player: { activeEffects?: unknown } | null | undefined, nowMs: number): boolean {
  const effects = player?.activeEffects;
  return Array.isArray(effects) && effects.some((e: any) => e?.charging === true && Number(e.endTime) > nowMs);
}

/** One who cannot stop and is held where they stand (a stun, a wall of the engine's) asks to walk again this often (ms). */
const CHARGE_ASK_MS = 250;

/** The walk of someone who cannot stop: a way to walk where they stand still, and a stop once it is over and no key is held. */
export class ChargeWalk {
  private on = false;
  private askedAt = -Infinity;
  /** What is to be sent now, or null. `walking`: the way they walk, `facing`: the way they look, `held`: whether a key or the stick is held. */
  next(charging: boolean, walking: string, facing: string, held: boolean, now: number): string | null {
    const was = this.on;
    this.on = charging;
    if (charging) {
      if (walking || now - this.askedAt < CHARGE_ASK_MS) return null;
      this.askedAt = now;
      return facing || "down";
    }
    return was && walking && !held ? "abort" : null;
  }
}

/**
 * Whether an unnumbered point of the player from the server is taken (place): not while the walk goes on and the
 * engine has numbered nothing of it yet (a new node after a handoff, until it has the walk's input), unless it is a jump.
 */
export function takesUnnumbered(p: Pick<SelfPredictor, "numbered" | "walking">, jump: boolean): boolean {
  return jump || p.numbered || !p.walking();
}

/** The local player's walk (one per page). */
export const selfPrediction = new SelfPredictor();

/** A MOVEXY's data: numbered while the walk here is on ({ d, q }), else the direction as before. */
export function moveData(direction: string, now: number = performance.now(), player?: PredictedPlayer | null): string | { d: string; q: number; x?: number; y?: number } {
  if (!selfPrediction.active) return direction;
  const lower = String(direction).toLowerCase();
  const q = selfPrediction.input(lower === "abort" ? "" : lower, now, player);
  // A stop says where the walk here stopped (the engine's agreedStop), so the player does not move after it.
  return lower === "abort" ? { d: direction, q, x: selfPrediction.x, y: selfPrediction.y } : { d: direction, q };
}

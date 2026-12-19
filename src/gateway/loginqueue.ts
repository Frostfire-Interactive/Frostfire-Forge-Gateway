/**
 * The login queue. Each node of a realm takes only so many logins at a time (the per-node limit); the rest wait in
 * that node's line, in order, and are told their place. A player joins the line of the node it would land on (the
 * webserver picks it as it would for the ticket), so a node that is given more players than the others fills its own
 * places without holding the others back. A login let in is counted until its node says it is done (the engine's
 * socket/loginqueue.ts, through /logins-done) or its hold time runs out, so a node that never reports cannot shut its
 * line for good.
 *
 * Each node's limit adapts to how long its logins take (from being let in to the node's report), the way adaptive
 * concurrency limits work: it is cut by a fifth when the slowest logins of the last second or so went past the target
 * time, and raised by one when they were well under it while the node was using its whole limit. A node busy with the
 * players already on it is then given fewer logins at a time, each of them quick, and the line takes up the rest.
 *
 * The page asks for its turn every second (/api/gateway/connection-token), and each ask is answered at once. A place
 * that frees while a player is between asks is kept for it (GRANT_MS). An ask may also be held for a place (`waitMs`),
 * which callers with few connections to spare should not use.
 *
 * A realm whose cluster is not up yet (isReady: one of its nodes says its region's nodes are not all live) lets no one
 * in, whether the queue is on or off: every player waits in line, told so (`starting`), until it is up.
 */

export interface LoginQueueSettings {
  /** Off: every login is let in at once. */
  enabled: boolean;
  /** Logins in progress at a time per node; with `adaptive`, the most a node's limit may grow to. */
  perNode: number;
  /** Each node's limit follows its login times (between `minPerNode` and `perNode`). Off: `perNode` for every node. */
  adaptive: boolean;
  /** The least a node's adaptive limit may fall to. */
  minPerNode: number;
  /** The login time (let in to done) the adaptive limit aims at for the slowest logins (the 90th percentile). */
  targetMs: number;
  /** How long a login let in is counted when its node does not report it done. */
  holdMs: number;
}

/** The queue's settings, from the gateway's environment. */
export function loginQueueSettings(): LoginQueueSettings {
  const positive = (name: string, fallback: number) => {
    const value = Number(process.env[name]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
  };
  const perNode = positive("LOGIN_QUEUE_PER_NODE", 40);
  return {
    enabled: (process.env.LOGIN_QUEUE ?? "true").toLowerCase() !== "false",
    perNode,
    adaptive: (process.env.LOGIN_QUEUE_ADAPTIVE ?? "true").toLowerCase() !== "false",
    minPerNode: Math.min(perNode, positive("LOGIN_QUEUE_MIN_PER_NODE", 4)),
    targetMs: positive("LOGIN_QUEUE_TARGET_MS", 3_000),
    holdMs: positive("LOGIN_QUEUE_HOLD_MS", 30_000),
  };
}

export type Turn =
  /** Let in. `nodeId`: the node whose place it took (the one asked with when the queue was not used); `waitedMs`: time in line. */
  | { admitted: true; nodeId: string | null; waitedMs: number }
  | { admitted: false; position: number; waiting: number; etaSeconds: number | null; nodeId: string; starting?: true }
  /** Not in line yet: ask again with the node the player would land on. */
  | { admitted: false; needNode: true };

type Waiter = {
  /** Its key in `waiters` (realm and account). */
  key: string;
  realm: string;
  node: string;
  joinedAt: number;
  /** The last time this player asked: one that stops asking leaves the line. */
  seenAt: number;
  /** Let in while not asking: the place is kept for it until it asks again (or GRANT_MS passes). */
  grantedAt: number | null;
  /** The ask being held, if any. */
  wake: (() => void) | null;
};

/** A player who has not asked for this long has left the line (the page asks every second). */
export const STALE_MS = 20_000;
/** A place given to a player who is between asks is kept this long. */
export const GRANT_MS = 10_000;
/** Logins let in over this window give a line's speed, for the estimated wait. */
const RATE_WINDOW_MS = 60_000;
/** The adaptive limit is weighed at most this often per node, from the logins done since. */
export const ADAPT_MS = 1_000;
/** Login times needed to weigh the limit (fewer: it waits, unless logins in progress are already past the target). */
const ADAPT_SAMPLES = 5;

type Adaptive = {
  limit: number;
  /** Login times (ms) done since the limit was last weighed. */
  times: number[];
  /** The most logins in progress since then. */
  peak: number;
  weighedAt: number;
};

export class LoginQueue {
  /** By node: the logins let in and not yet done, ticket token -> when. */
  private inProgress = new Map<string, Map<string, number>>();
  /** Which node each counted token is counted on. */
  private nodeOfToken = new Map<string, string>();
  /** By node: its line, first in line first. */
  private lines = new Map<string, Waiter[]>();
  /** By realm and account: the player's place in a line. */
  private waiters = new Map<string, Waiter>();
  private admittedAt = new Map<string, number[]>();
  private adaptive = new Map<string, Adaptive>();

  constructor(
    private settings: () => LoginQueueSettings,
    /** Whether the node is live in the realm. */
    private isLive: (realm: string, node: string) => boolean,
    private now: () => number = () => Date.now(),
    /** Whether the realm's cluster is up: until it is, no one is let in. */
    private isReady: (realm: string) => boolean = () => true,
  ) {}

  /**
   * Lets the login in now, or after up to `waitMs` when a place frees; otherwise says where it is in line. `node`: the
   * node the player would land on, needed only to join a line.
   */
  async turn(realm: string, account: string, token: string, node: string | null, waitMs: number): Promise<Turn> {
    const settings = this.settings();
    const key = `${realm}\u0000${account}`;
    const ready = this.isReady(realm);
    if (!settings.enabled && ready) {
      // Off: let in at once (a place taken while the realm was starting is let go).
      const held = this.waiters.get(key);
      if (held) this.remove(held);
      return { admitted: true, nodeId: held?.node ?? node, waitedMs: held ? this.now() - held.joinedAt : 0 };
    }

    let waiter = this.waiters.get(key);
    if (waiter && !this.isLive(realm, waiter.node)) {
      // Its node went away: the place is lost with it, and the player joins the line of the node picked now.
      this.remove(waiter);
      waiter = undefined;
    }
    if (!waiter) {
      if (!node) return { admitted: false, needNode: true };
      // A node the gateway does not list: nothing to protect here, the ticket route answers for it.
      if (!this.isLive(realm, node)) return { admitted: true, nodeId: node, waitedMs: 0 };
      waiter = { key, realm, node, joinedAt: this.now(), seenAt: this.now(), grantedAt: null, wake: null };
      this.waiters.set(key, waiter);
      this.lineOf(node).push(waiter);
    }
    waiter.seenAt = this.now();
    // A second tab of the same player: the older ask is answered with its place, the newer one waits.
    waiter.wake?.();
    waiter.wake = null;
    this.prune(waiter.node, settings);
    this.pump(waiter.node, settings);

    if (waiter.grantedAt === null && waitMs > 0) {
      const held = waiter;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          held.wake = null;
          resolve();
        }, waitMs);
        held.wake = () => {
          clearTimeout(timer);
          held.wake = null;
          resolve();
        };
      });
      waiter.seenAt = this.now();
    }

    if (waiter.grantedAt !== null) {
      this.remove(waiter);
      this.count(waiter.node, token);
      return { admitted: true, nodeId: waiter.node, waitedMs: this.now() - waiter.joinedAt };
    }
    const line = this.lineOf(waiter.node).filter((w) => w.grantedAt === null);
    const position = Math.max(1, line.indexOf(waiter) + 1);
    if (!this.isReady(realm)) return { admitted: false, position, waiting: line.length, etaSeconds: null, nodeId: waiter.node, starting: true };
    return { admitted: false, position, waiting: line.length, etaSeconds: this.eta(waiter.node, position), nodeId: waiter.node };
  }

  /** Logins done (by ticket token): their places go to the next in their node's line. */
  done(tokens: string[]): void {
    const settings = this.settings();
    const nodes = new Set<string>();
    for (const token of tokens) {
      const node = this.nodeOfToken.get(token);
      if (node === undefined) continue;
      this.nodeOfToken.delete(token);
      const held = this.inProgress.get(node);
      const at = held?.get(token);
      held?.delete(token);
      if (at !== undefined) this.adaptiveOf(node, settings).times.push(this.now() - at);
      nodes.add(node);
    }
    for (const node of nodes) this.pump(node, settings);
  }

  /** Frees logins past their hold time and lets the next players in: run every second, as holds end without an ask. */
  sweep(): void {
    const settings = this.settings();
    for (const node of new Set([...this.lines.keys(), ...this.inProgress.keys()])) {
      this.prune(node, settings);
      this.adapt(node, settings);
      this.pump(node, settings);
      if (this.lineOf(node).length === 0 && (this.inProgress.get(node)?.size ?? 0) === 0) {
        this.lines.delete(node);
        this.inProgress.delete(node);
      }
    }
  }

  /** Each node with a line or logins in progress: its limit, logins in progress and players waiting. */
  summary(): { node: string; limit: number; inProgress: number; waiting: number }[] {
    return [...new Set([...this.lines.keys(), ...this.inProgress.keys()])].sort().map((node) => ({
      node,
      limit: this.limitOf(node),
      inProgress: this.inProgressOn(node),
      waiting: this.waitingOn(node),
    }));
  }

  /** The node's limit on logins in progress now. */
  limitOf(node: string): number {
    const settings = this.settings();
    return settings.adaptive ? this.adaptiveOf(node, settings).limit : Math.max(0, Math.floor(settings.perNode));
  }

  private adaptiveOf(node: string, settings: LoginQueueSettings): Adaptive {
    let state = this.adaptive.get(node);
    if (!state) {
      // A new node starts at its most and comes down if its logins are slow.
      state = { limit: Math.max(1, Math.floor(settings.perNode)), times: [], peak: 0, weighedAt: this.now() };
      this.adaptive.set(node, state);
    }
    return state;
  }

  /** Weighs the node's limit against the login times since it was last weighed (see the top of this file). */
  private adapt(node: string, settings: LoginQueueSettings): void {
    if (!settings.adaptive) return;
    const state = this.adaptiveOf(node, settings);
    const now = this.now();
    if (now - state.weighedAt < ADAPT_MS) return;
    const most = Math.max(1, Math.floor(settings.perNode));
    const least = Math.max(1, Math.min(most, Math.floor(settings.minPerNode)));
    // Logins still in progress past the target count too: a node too busy to finish any would never be weighed.
    const late = [...(this.inProgress.get(node)?.values() ?? [])].filter((at) => now - at > settings.targetMs).map((at) => now - at);
    const times = [...state.times, ...late].sort((a, b) => a - b);
    // Fewer than that are kept for the next weighing; a limit under ADAPT_SAMPLES needs only its own number.
    if (times.length < Math.min(ADAPT_SAMPLES, state.limit) && late.length === 0) return;
    const slowest = times[Math.min(times.length - 1, Math.floor(times.length * 0.9))] ?? 0;
    if (slowest > settings.targetMs) state.limit = Math.max(least, Math.floor(state.limit * 0.8));
    else if (slowest < settings.targetMs * 0.75 && state.peak >= state.limit - 1) state.limit = Math.min(most, state.limit + 1);
    state.limit = Math.min(most, Math.max(least, state.limit));
    state.times = [];
    state.peak = this.inProgressOn(node);
    state.weighedAt = now;
  }

  /** Players waiting in the node's line (not yet let in). */
  waitingOn(node: string): number {
    return this.lineOf(node).filter((w) => w.grantedAt === null).length;
  }

  /** Logins in progress on the node, places kept for players between asks included. */
  inProgressOn(node: string): number {
    return (this.inProgress.get(node)?.size ?? 0) + this.lineOf(node).filter((w) => w.grantedAt !== null).length;
  }

  private lineOf(node: string): Waiter[] {
    let line = this.lines.get(node);
    if (!line) this.lines.set(node, (line = []));
    return line;
  }

  private remove(waiter: Waiter): void {
    if (this.waiters.get(waiter.key) === waiter) this.waiters.delete(waiter.key);
    const line = this.lineOf(waiter.node);
    const at = line.indexOf(waiter);
    if (at >= 0) line.splice(at, 1);
  }

  private count(node: string, token: string): void {
    let held = this.inProgress.get(node);
    if (!held) this.inProgress.set(node, (held = new Map()));
    const now = this.now();
    held.set(token, now);
    this.nodeOfToken.set(token, node);
    const times = this.admittedAt.get(node) ?? [];
    times.push(now);
    while (times.length && now - times[0] > RATE_WINDOW_MS) times.shift();
    this.admittedAt.set(node, times);
  }

  /** Lets in the first in the node's line while it has room. */
  private pump(node: string, settings: LoginQueueSettings): void {
    // Off (and the realm up): every waiter is let in.
    const capacity = !settings.enabled ? Infinity : settings.adaptive ? this.adaptiveOf(node, settings).limit : Math.max(0, Math.floor(settings.perNode));
    let used = this.inProgressOn(node);
    for (const waiter of this.lineOf(node)) {
      if (used >= capacity) break;
      if (waiter.grantedAt !== null) continue;
      // The realm is starting: its players keep their places, in order, until its nodes are all up.
      if (!this.isReady(waiter.realm)) continue;
      waiter.grantedAt = this.now();
      used++;
      waiter.wake?.();
    }
    if (settings.adaptive) {
      const state = this.adaptiveOf(node, settings);
      state.peak = Math.max(state.peak, used);
    }
  }

  /** Drops logins past their hold time, places not taken in time, and players who stopped asking. */
  private prune(node: string, settings: LoginQueueSettings): void {
    const now = this.now();
    const held = this.inProgress.get(node);
    if (held) {
      for (const [token, at] of held) {
        if (now - at > settings.holdMs) {
          held.delete(token);
          this.nodeOfToken.delete(token);
          // Never reported: as slow as a login can be.
          if (settings.adaptive) this.adaptiveOf(node, settings).times.push(settings.holdMs);
        }
      }
    }
    const line = this.lineOf(node);
    for (let i = line.length - 1; i >= 0; i--) {
      const waiter = line[i];
      if (waiter.wake) continue;
      const gone = waiter.grantedAt !== null ? now - waiter.grantedAt > GRANT_MS : now - waiter.seenAt > STALE_MS;
      if (!gone) continue;
      line.splice(i, 1);
      if (this.waiters.get(waiter.key) === waiter) this.waiters.delete(waiter.key);
    }
  }

  /** Seconds until `position` is let in, at the rate the node let logins in over the last minute; null while unknown. */
  private eta(node: string, position: number): number | null {
    const now = this.now();
    const times = (this.admittedAt.get(node) ?? []).filter((t) => now - t <= RATE_WINDOW_MS);
    if (times.length < 2) return null;
    const span = Math.max(1, now - times[0]) / 1000;
    return Math.ceil(position / (times.length / span));
  }
}

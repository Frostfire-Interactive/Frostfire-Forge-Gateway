// The server's clock, as the client works it out. SERVER_TIME alone sets it late: it comes while the game loads, and what
// is busy loading reads it seconds after it was sent. So the server is also asked the time (a PING, whose PONG carries
// it): an answer is right to within half its round trip, and the quickest of the last few is the one kept.

/** How many of the last answers the quickest is taken from. */
export const CLOCK_SAMPLES = 5;
/** ms between questions: quick ones after a SERVER_TIME until CLOCK_SAMPLES were asked, then slow ones. */
const ASK_QUICK_MS = 1000, ASK_SLOW_MS = 30_000;

export class ServerClock {
  /** What the server's clock is ahead of the local one by, and how long the round trip that told so took. */
  private samples: Array<{ ahead: number; trip: number }> = [];
  private ahead: number | null = null;

  constructor(private local: () => number = () => Date.now()) {}

  /** Whether the server has said the time yet. */
  get known(): boolean {
    return this.ahead !== null;
  }

  /** The server's clock now, in ms (the local clock before it is known). */
  now(): number {
    return this.local() + (this.ahead ?? 0);
  }

  /**
   * A SERVER_TIME. It was sent before it is read, so the server's clock is at least this: it sets a clock no answer has
   * set yet, and one set by an answer only when it shows that clock behind by more than the answer could be wrong by
   * (another node's clock).
   */
  told(serverMs: number): void {
    if (!Number.isFinite(serverMs)) return;
    const ahead = serverMs - this.local(), best = this.best();
    if (best && ahead - best.ahead <= best.trip / 2) return;
    if (best) this.samples = [];
    this.ahead = ahead;
  }

  /** The data of a PING that asks the time: the server sends it back with its answer. */
  question(): { clockPing: number } {
    return { clockPing: this.local() };
  }

  /** A PONG: whether it answered a question of this clock's. */
  answered(data: unknown, serverMs: unknown): boolean {
    const asked = (data as any)?.clockPing, now = this.local();
    if (typeof asked !== "number" || typeof serverMs !== "number" || !Number.isFinite(serverMs)) return false;
    const trip = now - asked;
    if (!(trip >= 0)) return false;
    this.samples.push({ ahead: serverMs + trip / 2 - now, trip });
    if (this.samples.length > CLOCK_SAMPLES) this.samples.shift();
    this.ahead = this.best()!.ahead;
    return true;
  }

  private best(): { ahead: number; trip: number } | null {
    return this.samples.reduce<{ ahead: number; trip: number } | null>((b, s) => (!b || s.trip < b.trip ? s : b), null);
  }
}

export const serverClock = new ServerClock();

let asking: ReturnType<typeof setTimeout> | null = null;

/** Asks the server the time from now on: a few times at once, then now and then. Called again (a new login), it starts over. */
export function keepAskingTime(send: (data: { clockPing: number }) => void): void {
  if (asking) clearTimeout(asking);
  let quick = CLOCK_SAMPLES;
  const ask = () => {
    asking = setTimeout(ask, --quick > 0 ? ASK_QUICK_MS : ASK_SLOW_MS);
    send(serverClock.question());
  };
  ask();
}

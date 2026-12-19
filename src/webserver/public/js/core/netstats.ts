/**
 * What the connection carries, for the network overlay (F3, netmenu.ts): every packet sent and received, with its size
 * and, for what is received, whether it came on the stream or as a datagram. Kept per second for the last
 * HISTORY_SECONDS, which the graph draws and the rates are averaged over.
 */

/** How many whole seconds the graph shows. */
export const HISTORY_SECONDS = 60;
/** The rates are averaged over this many of the last whole seconds. */
export const RATE_SECONDS = 5;

export type Channel = "stream" | "datagram";

export interface SecondStat {
  /** The second (Math.floor of ms / 1000). */
  at: number;
  inCount: number;
  outCount: number;
  inBytes: number;
  outBytes: number;
  datagrams: number;
  stream: number;
}

export interface Rates {
  inPerSecond: number;
  outPerSecond: number;
  inBytesPerSecond: number;
  outBytesPerSecond: number;
  /** The share of the packets received that came as datagrams, 0 to 1 (null when none came). */
  datagramShare: number | null;
  averageInBytes: number | null;
  averageOutBytes: number | null;
}

export interface Totals {
  inCount: number;
  outCount: number;
  inBytes: number;
  outBytes: number;
}

function emptySecond(at: number): SecondStat {
  return { at, inCount: 0, outCount: 0, inBytes: 0, outBytes: 0, datagrams: 0, stream: 0 };
}

export class NetStats {
  private seconds: SecondStat[] = [];
  private totals: Totals = { inCount: 0, outCount: 0, inBytes: 0, outBytes: 0 };

  constructor(private now: () => number = () => Date.now()) {}

  /** A packet received: its size on the wire, and how it came. */
  received(bytes: number, channel: Channel): void {
    const second = this.current();
    const size = Math.max(0, bytes | 0);
    second.inCount++;
    second.inBytes += size;
    if (channel === "datagram") second.datagrams++;
    else second.stream++;
    this.totals.inCount++;
    this.totals.inBytes += size;
  }

  /** A packet sent: its size on the wire. */
  sent(bytes: number): void {
    const second = this.current();
    const size = Math.max(0, bytes | 0);
    second.outCount++;
    second.outBytes += size;
    this.totals.outCount++;
    this.totals.outBytes += size;
  }

  /** The last HISTORY_SECONDS whole seconds, oldest first, a second with nothing in it as zeros. */
  history(): SecondStat[] {
    const nowSecond = Math.floor(this.now() / 1000);
    const bySecond = new Map(this.seconds.map((s) => [s.at, s]));
    const out: SecondStat[] = [];
    for (let at = nowSecond - HISTORY_SECONDS; at < nowSecond; at++) out.push(bySecond.get(at) ?? emptySecond(at));
    return out;
  }

  /** Per second, over the last RATE_SECONDS whole seconds. */
  rates(): Rates {
    const window = this.history().slice(-RATE_SECONDS);
    const sum = (pick: (s: SecondStat) => number) => window.reduce((total, s) => total + pick(s), 0);
    const inCount = sum((s) => s.inCount);
    const outCount = sum((s) => s.outCount);
    const inBytes = sum((s) => s.inBytes);
    const outBytes = sum((s) => s.outBytes);
    const datagrams = sum((s) => s.datagrams);
    return {
      inPerSecond: inCount / RATE_SECONDS,
      outPerSecond: outCount / RATE_SECONDS,
      inBytesPerSecond: inBytes / RATE_SECONDS,
      outBytesPerSecond: outBytes / RATE_SECONDS,
      datagramShare: inCount > 0 ? datagrams / inCount : null,
      averageInBytes: inCount > 0 ? inBytes / inCount : null,
      averageOutBytes: outCount > 0 ? outBytes / outCount : null,
    };
  }

  /** Everything since the page connected. */
  total(): Totals {
    return { ...this.totals };
  }

  private current(): SecondStat {
    const at = Math.floor(this.now() / 1000);
    let last = this.seconds[this.seconds.length - 1];
    if (!last || last.at !== at) {
      last = emptySecond(at);
      this.seconds.push(last);
      // Kept: the seconds the graph shows, and the one under way.
      while (this.seconds.length > 0 && this.seconds[0]!.at < at - HISTORY_SECONDS) this.seconds.shift();
    }
    return last;
  }
}

/** A size in bytes as text: B, KB or MB. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "-";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** A rate as text, with one decimal under 10. */
export function formatRate(perSecond: number): string {
  if (!Number.isFinite(perSecond)) return "-";
  return perSecond < 10 ? perSecond.toFixed(1) : String(Math.round(perSecond));
}

/** The top of a graph's scale for `peak`: 1, 2 or 5 times a power of ten, at least 1. */
export function niceCeiling(peak: number): number {
  if (!(peak > 1)) return 1;
  const power = 10 ** Math.floor(Math.log10(peak));
  for (const step of [1, 2, 5, 10]) if (step * power >= peak) return step * power;
  return 10 * power;
}

/** The one record the page keeps. */
export const netStats = new NetStats();

/** A ping not answered in this long counts as unanswered. */
export const PING_TIMEOUT_MS = 5000;

export interface PingReadings {
  /** Smoothed round trip (1/8 of each new sample, as TCP does), ms. */
  rtt: number | null;
  /** The lowest round trip seen, ms. */
  minRtt: number | null;
  /** How far round trips stray from the smoothed one (1/4 of each new deviation), ms. */
  jitter: number | null;
  sent: number;
  unanswered: number;
}

/**
 * Round trip timing for the network overlay: the overlay sends a PING carrying `{ netPing: id }` and the server sends
 * the same data back as a PONG. WebTransport gives no readings of its own in Chromium.
 */
export class PingMeter {
  private nextId = 1;
  private pending = new Map<number, number>();
  private rtt: number | null = null;
  private minRtt: number | null = null;
  private jitter: number | null = null;
  private sent = 0;
  private unanswered = 0;

  constructor(private now: () => number = () => performance.now()) {}

  /** A new ping: the data to send with it. */
  ping(): { netPing: number } {
    this.expire();
    const id = this.nextId++;
    this.pending.set(id, this.now());
    this.sent++;
    return { netPing: id };
  }

  /** A PONG's data: true when it answered one of these pings. */
  answer(data: unknown): boolean {
    const id = Number((data as any)?.netPing);
    const sentAt = this.pending.get(id);
    if (sentAt === undefined) return false;
    this.pending.delete(id);
    const sample = Math.max(0, this.now() - sentAt);
    this.minRtt = this.minRtt === null ? sample : Math.min(this.minRtt, sample);
    if (this.rtt === null) {
      this.rtt = sample;
      this.jitter = sample / 2;
    } else {
      this.jitter = 0.75 * this.jitter! + 0.25 * Math.abs(this.rtt - sample);
      this.rtt = 0.875 * this.rtt + 0.125 * sample;
    }
    return true;
  }

  readings(): PingReadings {
    this.expire();
    return { rtt: this.rtt, minRtt: this.minRtt, jitter: this.jitter, sent: this.sent, unanswered: this.unanswered };
  }

  private expire(): void {
    const now = this.now();
    for (const [id, sentAt] of this.pending) {
      if (now - sentAt < PING_TIMEOUT_MS) continue;
      this.pending.delete(id);
      this.unanswered++;
    }
  }
}

/** The one meter the page keeps. */
export const pingMeter = new PingMeter();

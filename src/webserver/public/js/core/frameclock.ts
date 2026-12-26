/** A frame time older than this is from before a stall: the clock is taken, so nothing is drawn that far in the past. */
export const STALE_FRAME_MS = 100;

/**
 * The time a frame is drawn for: the browser's own time for it (`stamp`, what requestAnimationFrame passes), which comes as
 * evenly as the screen shows frames. The clock when the frame's code runs is later by whatever ran before it (a packet, a
 * cleanup of memory), more in one frame than in the next: walked by that, the world went a step too far and then too short.
 * `last`: the time of the frame before, which this is never before. `even`: for a browser whose time for a frame is a rough one.
 */
export function frameTime(stamp: number | undefined, clock: number, last: number, even?: EvenFrames | null): number {
  const usable = stamp !== undefined && stamp <= clock && clock - stamp <= STALE_FRAME_MS;
  return Math.max(last, usable ? (even ? even.next(stamp) : stamp) : clock);
}

/** A pause longer than this begins the count of even frames anew. */
const PAUSE_MS = 100;
/** How much of what a frame is early or late is taken as the frames' own time. Little: it is mostly the browser's. */
const PHASE = 0.1;
/** The rates a screen is refreshed at under Safari, as ms to a refresh: a phone that saves power, most, and the fast ones. */
const REFRESHES = [1000 / 30, 1000 / 60, 1000 / 120];
/** How far the gaps between frames may be from whole refreshes, as part of one, for a rate to be taken, and to be kept. */
const TAKEN = 0.2, KEPT = 0.3;

/**
 * Safari's time for a frame is the moment it began to work on it, in whole milliseconds: 15, 18, 16, 19 where the screen shows
 * one every 16.67. Walked by that, the map went unevenly on a screen that was even. The screen's own frames are found in them
 * here: a frame is a whole number of the screen's after the one before, and what is left over is let in a little at a time.
 */
export class EvenFrames {
  /** Ms from one refresh of the screen to the next, 0 before it is known. */
  every = 0;
  private at = 0;
  private last = -Infinity;
  private gaps: number[] = [];

  /** The time of the screen's frame for the browser's `stamp`. */
  next(stamp: number): number {
    const gap = stamp - this.last;
    this.last = stamp;
    if (!(gap > 0 && gap <= PAUSE_MS)) {
      this.gaps.length = 0;
      return (this.at = stamp);
    }
    this.gaps.push(gap);
    if (this.gaps.length > 31) this.gaps.shift();
    const every = this.rate();
    if (every !== this.every) {
      this.every = every;
      return (this.at = stamp);
    }
    const due = this.at + Math.max(1, Math.round((stamp - this.at) / every)) * every;
    return (this.at = due + (stamp - due) * PHASE);
  }

  /** The slowest rate the frames fit, late ones too: those are whole refreshes late. (The usual gap told it before: on a phone
   *  that was late for every other frame it went from one refresh to two and back.) */
  private rate(): number {
    const off = (every: number) => this.gaps.reduce((sum, gap) => sum + Math.abs(gap - Math.max(1, Math.round(gap / every)) * every), 0) / this.gaps.length / every;
    const fits = REFRESHES.find((every) => (every !== this.every ? off(every) < TAKEN : off(every) < KEPT));
    return fits ?? REFRESHES.at(-1)!;
  }
}

// The rules of the timing bar (timingbar.ts). No imports, so the tests load it alone.

/** Where the marker is (0 to 1) `ms` after a round was shown. It starts at the left end. The same as the engine's (socket/timingcast.ts). */
export function markerAt(ms: number, cross: number): number {
  const way = (ms / cross) % 2;
  return way <= 1 ? way : 2 - way;
}

export const missesLeft = (left: number): string => (left > 0 ? `${left} ${left === 1 ? "miss" : "misses"} left` : "No misses left");

/** How a bar that is over ended, to be shown a moment longer. Null when it was broken off. `left`: the misses its last round still allowed. */
export function endMark({ ok, last }: { ok: boolean; last: "hit" | "miss" | null }, left: number): "hit" | "miss" | null {
  if (ok) return "hit";
  return last === "miss" && left <= 0 ? "miss" : null;
}

/**
 * Whether the interact key belongs to the bar: while it is open, and for the release of a press the bar took, which comes
 * after the bar closed when that press ended it.
 */
export function barKey(open: () => boolean): { down(): boolean; up(): boolean } {
  let taken = false;
  return {
    down: () => (taken = open()),
    up: () => {
      const mine = taken || open();
      taken = false;
      return mine;
    },
  };
}

/** A bar tried out in the Profession Editor, which plays both sides. */
export interface Trial { state: "idle" | "on" | "hit" | "miss"; hits: number; missed: number }
export const NO_TRIAL: Trial = { state: "idle", hits: 0, missed: 0 };

/** A trial after a press, or after a round that nobody pressed in (`inside` false). Over once its state is "hit" or "miss". */
export function tried({ hits, missed }: Trial, inside: boolean, need: number, misses: number): Trial {
  const next = { hits: hits + (inside ? 1 : 0), missed: missed + (inside ? 0 : 1) };
  return { ...next, state: next.hits >= need ? "hit" : next.missed > misses ? "miss" : "on" };
}

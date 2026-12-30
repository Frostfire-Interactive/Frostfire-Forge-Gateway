// While the player has a target, the plates of all other players and creatures are faint, so the target stands out in a crowd.

/** How clear the others are then, until the server says otherwise. */
let faint = 0.2;
/** The same as the server sends it, in percent. Nonsense or nothing changes nothing. */
export function setFaintPlates(percent: unknown): void {
  const n = Number(percent ?? NaN);
  if (n >= 0 && n <= 100) faint = n / 100;
}
/** ms from one to the other. */
const CHANGE_MS = 180;

let on = false;
/** Whether the player has a target, set once a frame. */
export const fadeNames = (targeting: boolean): void => { on = targeting; };

const shown = new WeakMap<object, { alpha: number; at: number }>();

/** How clear someone's plate is now. `stays`: it is the target's, or the player's own. */
export function nameAlpha(host: object, stays: boolean, now = performance.now()): number {
  const goal = on && !stays ? faint : 1, was = shown.get(host);
  // (one that comes into view has it already)
  if (!was) shown.set(host, { alpha: goal, at: now });
  else {
    const step = Math.max(0, now - was.at) / CHANGE_MS * (1 - faint);
    was.alpha = was.alpha < goal ? Math.min(goal, was.alpha + step) : Math.max(goal, was.alpha - step);
    was.at = now;
  }
  return shown.get(host)!.alpha;
}

/** The loading screen's line while a login waits in the login queue (gateway/loginqueue.ts): its place, and the wait when known. */
export function queueHint(position: number, waiting: number, etaSeconds: number | null, starting = false): string {
  const place = `${Math.max(1, Math.floor(position))} of ${Math.max(1, Math.floor(waiting), Math.floor(position))} in line`;
  // The realm's servers are still starting: the wait is theirs, not the line's.
  if (starting) return `The realm is starting up. ${place}`;
  if (etaSeconds === null || !Number.isFinite(etaSeconds)) return place;
  const seconds = Math.max(1, Math.ceil(etaSeconds));
  if (seconds < 60) return `${place}, about ${seconds} s`;
  return `${place}, about ${Math.ceil(seconds / 60)} min`;
}

/** How long the page waits before asking for its turn again. */
export const QUEUE_ASK_MS = 1_000;

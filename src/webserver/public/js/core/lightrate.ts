// The light at night lies on canvases of its own over the game's. While the view stands still, a screen of 120 Hz and more
// gets them drawn anew on every second or third frame only: they are soft and change slowly. Whenever the view moves they
// are drawn with it, or the light would come after the ground it lies on.

/** ms between two drawings of the light, at the least, while the view stands still. */
const LIGHT_MS = 1000 / 72;

let last = -1, interval = 1000 / 60, since = Infinity, view = "";

/** At the start of a frame that is drawn: whether its light is drawn too. `m`: where the world is on the canvas. */
export function lightDue(now: number, m: { a: number; e: number; f: number }, width: number, height: number): boolean {
  const took = now - last, seen = `${m.a},${m.e},${m.f},${width},${height}`;
  last = now;
  if (took > 0 && took < 100) interval += (took - interval) * 0.05;
  if (++since < Math.max(1, Math.round(LIGHT_MS / interval)) && seen === view) return false;
  since = 0;
  view = seen;
  return true;
}

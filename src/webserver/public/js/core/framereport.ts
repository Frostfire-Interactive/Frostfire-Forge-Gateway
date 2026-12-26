// How evenly a phone draws the game while its player walks, for the server's log: what is slow on a phone is seen on that phone
// only.
import { reportInfo } from "./clientlog.js";
import { getGL } from "./glmap/context.js";
import { PHONE } from "./renderpath.js";

/** So many frames of walking make a report, and so many reports are sent each time the game is loaded. */
const FRAMES = 600, REPORTS = 3;
/** Every so many frames the graphics card is asked when it was done with one. */
const CARD_EVERY = 12;

/** One drawn frame: its time, the browser's own, when work on it began, and the camera; `pixels`: the screen's to one of the world's. */
export interface DrawnFrame { now: number; stamp: number | undefined; began: number; x: number; y: number; pixels: number }

const taken = { apart: [] as number[], work: [] as number[], after: [] as number[], card: [] as number[], uneven: [] as number[] };
let sent = 0, count = 0, last = { now: 0, stamp: 0, x: 0, y: 0, speed: 0 };

export const spread = (all: number[]): string => {
  const sorted = [...all].sort((a, b) => a - b);
  return sorted.length ? [0.5, 0.95, 1].map((share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!.toFixed(1)).join("/") : "none";
};

/** The browser's own work on a frame comes after the game's (layout, painting, handing the picture on): a message sent to
 *  oneself arrives when it is over. */
const port = typeof MessageChannel === "undefined" || !PHONE ? null : new MessageChannel();
let doneAt = 0;
if (port) port.port1.onmessage = () => { if (doneAt) taken.after.push(performance.now() - doneAt); doneAt = 0; };

function timeCard(): void {
  const gl = getGL()?.gl;
  if (!(gl instanceof WebGL2RenderingContext)) return;
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), from = performance.now();
  if (!sync) return;
  gl.flush();
  const look = () => {
    const over = performance.now() - from;
    if (over < 200 && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) return void setTimeout(look, 1);
    gl.deleteSync(sync);
    taken.card.push(over);
  };
  setTimeout(look, 1);
}

export function noteFrame(frame: DrawnFrame, screen: () => string): void {
  if (!PHONE || sent >= REPORTS) return;
  const gap = frame.now - last.now, stamp = frame.stamp ?? 0, step = Math.hypot(frame.x - last.x, frame.y - last.y), speed = gap > 0 ? step / gap : 0;
  // (a frame of a walk that goes on: not the first, nor one after a pause or a jump)
  const walks = step > 0 && gap < 250 && step < 100;
  if (walks) {
    const over = performance.now();
    taken.apart.push(stamp - last.stamp);
    taken.work.push(over - frame.began);
    if (last.speed > 0) taken.uneven.push(Math.abs(speed - last.speed) * gap * frame.pixels);
    doneAt = over;
    port?.port2.postMessage(0);
    if (++count % CARD_EVERY === 0) timeCard();
  }
  last = { now: frame.now, stamp, x: frame.x, y: frame.y, speed: walks ? speed : 0 };
  if (count < FRAMES) return;
  reportInfo(`frames while walking (median/95%/worst): apart ${spread(taken.apart)} ms | game ${spread(taken.work)} ms | browser after it ${spread(taken.after)} ms | card done after ${spread(taken.card)} ms | uneven step ${spread(taken.uneven)} px | over 25 ms ${taken.apart.filter((g) => g > 25).length} of ${count} | ${screen()}`);
  for (const list of Object.values(taken)) list.length = 0;
  count = 0;
  sent++;
}

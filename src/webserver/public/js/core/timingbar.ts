import { sendRequest } from "./socket.js";
import { badgeLabel } from "./keybadge.js";
import { barKey, endMark, markerAt, missesLeft } from "./timing.js";

// The timing bar of an activity (TIMING_BAR): a marker runs back and forth, and the player presses the interact key or the
// bar while it is in the zone. The server picks the zone and judges the press by the time it is sent with.

/** ms: how long the mark of the last try stays once the bar is over. */
const END_SHOWN_MS = 700;

interface Round { text: string; round: number; at: number; size: number; cross: number; hits: number; need: number; left: number }
interface Bar {
  root: HTMLDivElement; text: HTMLElement; zone: HTMLElement; marker: HTMLElement; hits: HTMLElement; left: HTMLElement; mark: HTMLElement;
  round: Round; shownAt: number;
  /** Where the marker was pressed, or null while it runs. */
  pressed: number | null;
  over: boolean;
}
let bar: Bar | null = null;

const part = (className: string, text = ""): HTMLElement => {
  const made = document.createElement("div");
  made.className = className;
  made.textContent = text;
  return made;
};
const percent = (share: number): string => `${share * 100}%`;

function open(round: Round): Bar {
  const root = document.createElement("div");
  root.id = "timingbar";
  root.className = "ui";
  root.setAttribute("role", "button");
  const text = part("timing-text"), track = part("timing-track"), zone = part("timing-zone"), marker = part("timing-marker"), mark = part("timing-mark");
  const foot = part("timing-foot"), hits = part("timing-hits"), left = part("timing-left");
  mark.setAttribute("aria-live", "polite");
  track.append(zone, marker);
  foot.append(hits, mark, left);
  root.append(text, track, foot);
  root.addEventListener("pointerdown", (event) => {
    if (event.button === 0) press();
  });
  document.body.append(root);
  requestAnimationFrame(run);
  return { root, text, zone, marker, hits, left, mark, round, shownAt: 0, pressed: null, over: false };
}

function run(): void {
  if (!bar || bar.over) return;
  bar.marker.style.left = percent(bar.pressed ?? markerAt(performance.now() - bar.shownAt, bar.round.cross));
  requestAnimationFrame(run);
}

/** The hits made, of those needed: each a check mark in a box, so they can be told from the empty ones without their color. */
function showHits(bar: Bar, made: number): void {
  bar.hits.replaceChildren(...Array.from({ length: bar.round.need }, (_, i) => part(`timing-hit${i < made ? " made" : ""}`, i < made ? "✓" : "")));
  bar.hits.setAttribute("aria-label", `${made} of ${bar.round.need} hits`);
}

function showMark(bar: Bar, last: "hit" | "miss" | null): void {
  bar.mark.className = `timing-mark${last ? ` ${last}` : ""}`;
  bar.mark.textContent = last === "hit" ? "✓ Hit" : last === "miss" ? "✕ Missed" : "";
}

/** A TIMING_BAR packet: a new round, or the end. */
export function applyTimingBar(data: any): void {
  if (data?.state === "end") {
    finish(data);
    return;
  }
  if (data?.state !== "round" || !(data.cross > 0)) return;
  if (bar?.over) closeTimingBar();
  const round = data as Round;
  bar ??= open(round);
  Object.assign(bar, { round, shownAt: performance.now(), pressed: null });
  bar.text.textContent = round.text;
  bar.root.setAttribute("aria-label", `${round.text}. Press ${badgeLabel("interact")} while the marker is in the zone.`);
  bar.zone.style.left = percent(round.at - round.size / 2);
  bar.zone.style.width = percent(round.size);
  bar.left.textContent = missesLeft(round.left);
  showHits(bar, round.hits);
  showMark(bar, data.last ?? null);
}

/** The bar is over: how its last try went stays a moment, unless it was broken off. */
function finish(data: any): void {
  const mine = bar;
  if (!mine || mine.over) return;
  const last = endMark({ ok: data.ok === true, last: data.last ?? null }, mine.round.left);
  if (!last) {
    closeTimingBar();
    return;
  }
  mine.over = true;
  if (last === "hit") showHits(mine, mine.round.need);
  showMark(mine, last);
  setTimeout(() => {
    if (bar === mine) closeTimingBar();
  }, END_SHOWN_MS);
}

/** Takes the bar away: it is over, or the player left the map. */
export function closeTimingBar(): void {
  bar?.root.remove();
  bar = null;
}

function press(): void {
  if (!bar || bar.over || bar.pressed !== null) return;
  const ms = Math.round(performance.now() - bar.shownAt);
  bar.pressed = markerAt(ms, bar.round.cross);
  sendRequest({ type: "TIMING_PRESS", data: { round: bar.round.round, ms } });
}

const key = barKey(() => bar !== null && !bar.over);

/** The interact key went down: true when the bar took it, and nothing else may. */
export function timingKeyDown(): boolean {
  if (!key.down()) return false;
  press();
  return true;
}

/** The interact key was let go: true when it belonged to the bar. */
export const timingKeyUp = (): boolean => key.up();

import { markerAt, missesLeft, NO_TRIAL, tried, type Trial } from "./timing.js";
import { el } from "./toolkit.js";

// A timing bar to try out where one is set up: the same marker and zone as in the game, with nobody to judge it but the page.

const percent = (share: number): string => `${share * 100}%`;
/** A number of the form as it is typed, kept in its bounds. */
const within = (value: unknown, min: number, max: number): number => Math.min(max, Math.max(min, Number(value) || 0));

/** Begins at the first press, with the mouse, Space or Enter. `step` is read as it runs, so a change is felt at the next round. */
export function timingPreview(step: any, limits: { hits: number; misses: number }): HTMLElement {
  const box = el("button", "tl-timing");
  box.type = "button";
  box.dataset.keep = "timing-preview";
  const track = el("span", "tl-timing-track"), zone = el("span", "tl-timing-zone"), marker = el("span", "tl-timing-marker"), said = el("span", "tl-timing-said", "Click here, or press Space, to try it");
  said.setAttribute("aria-live", "polite");
  track.append(zone, marker);
  box.append(track, said);

  let trial: Trial = NO_TRIAL, shownAt = 0, size = 0, at = 0.5, cross = 1, round = 1, seen = false;
  const place = () => {
    size = within(step.zone, 1, 100) / 100;
    at = trial.state === "idle" ? 0.5 : size / 2 + Math.random() * (1 - size);
    zone.style.left = percent(at - size / 2);
    zone.style.width = percent(size);
  };
  const show = () => {
    place();
    cross = within(step.cross, 0.05, 600) * 1000;
    round = within(step.round, 0.05, 600) * 1000;
    shownAt = performance.now();
  };
  const judge = (inside: boolean, last = inside ? "Hit" : "Missed") => {
    const need = within(step.hits, 1, limits.hits), misses = within(step.misses, 0, limits.misses);
    trial = tried(trial, inside, need, misses);
    box.dataset.state = trial.state;
    said.textContent = trial.state === "hit" ? "Done. Press to try it again" : trial.state === "miss" ? "It went wrong. Press to try it again" : `${last}. ${trial.hits} of ${need} hits, ${missesLeft(misses - trial.missed).toLowerCase()}`;
    if (trial.state === "on") show();
  };
  const run = (now: number) => {
    // Not on the page yet, or not any more.
    if (!box.isConnected && seen) return;
    seen ||= box.isConnected;
    if (trial.state !== "on") return;
    marker.style.left = percent(markerAt(Math.max(0, now - shownAt), cross));
    if (now - shownAt > round) judge(false, "Too late");
    requestAnimationFrame(run);
  };
  const press = () => {
    if (trial.state === "on") return judge(Math.abs(markerAt(performance.now() - shownAt, cross) - at) <= size / 2);
    trial = { ...NO_TRIAL, state: "on" };
    box.dataset.state = "on";
    said.textContent = "Press while the marker is in the zone";
    show();
    requestAnimationFrame(run);
  };
  // judged when it is pressed, not when it is let go
  box.addEventListener("pointerdown", (event) => {
    if (event.button === 0) press();
  });
  box.addEventListener("keydown", (event) => {
    if (event.code !== "Space" && event.code !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) press();
  });
  // how a screen reader presses it
  box.addEventListener("click", (event) => {
    if (event.detail === 0) press();
  });
  place();
  return box;
}

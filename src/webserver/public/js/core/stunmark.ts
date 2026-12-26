/**
 * The mark of a stun on the player's own character: its icon and the time left, large in the middle of the screen.
 * Nothing here needs the page until showStun, so the times can be tested.
 */

export interface Stun {
  id: string;
  icon: string;
  /** When it is over, on this computer's clock. */
  endTime: number;
}

/**
 * The stun that lasts longest, from the effects the server sent. It rounds what is left up to whole seconds: no more
 * than the stun's own length is taken, and a stun already shown keeps its end when the effects come again.
 */
export function longestStun(effects: unknown, now: number, shown: Stun | null): Stun | null {
  let longest = null as Stun | null;
  for (const e of Array.isArray(effects) ? effects : []) {
    if (typeof e?.id !== "string" || !e.id.startsWith("stun:")) continue;
    const length = Number(e.duration) > 0 ? Number(e.duration) : Infinity;
    let endTime = now + Math.min(Number(e.remaining) || 0, length) * 1000;
    if (shown && shown.id === e.id && shown.endTime > now && Math.abs(endTime - shown.endTime) < 1000) endTime = shown.endTime;
    if (endTime > now && (!longest || endTime > longest.endTime)) longest = { id: e.id, icon: String(e.icon || ""), endTime };
  }
  return longest;
}

/** "2.4": tenths, as most stuns are over in a few seconds. */
export const stunTime = (endTime: number, now: number): string => (Math.max(0, endTime - now) / 1000).toFixed(1);

let current: Stun | null = null;
let frame = 0;

function tick(): void {
  frame = 0;
  const el = document.getElementById("stun-mark");
  const now = Date.now();
  if (!el || !current || current.endTime <= now) {
    current = null;
    el?.classList.remove("shown");
    return;
  }
  const time = el.querySelector(".stun-time") as HTMLElement;
  const text = stunTime(current.endTime, now);
  if (time.textContent !== text) time.textContent = text;
  frame = requestAnimationFrame(tick);
}

/** Shows the stun among the player's own effects, or takes the mark away when there is none. */
export function showStun(effects: unknown, missingIcon: string): void {
  current = longestStun(effects, Date.now(), current);
  let el = document.getElementById("stun-mark");
  if (current && !el) {
    el = document.createElement("div");
    el.id = "stun-mark";
    const slot = document.createElement("div");
    slot.className = "stun-slot";
    const img = new Image();
    img.draggable = false;
    img.alt = "";
    img.addEventListener("error", () => {
      if (img.src !== img.dataset.missing) img.src = img.dataset.missing!;
    });
    slot.append(img);
    const word = document.createElement("span");
    word.className = "stun-word";
    word.textContent = "Stunned";
    const time = document.createElement("span");
    time.className = "stun-time";
    const line = document.createElement("div");
    line.className = "stun-line";
    line.append(word, time);
    el.append(slot, line);
    document.body.appendChild(el);
  }
  if (current && el) {
    const img = el.querySelector("img") as HTMLImageElement;
    img.dataset.missing = missingIcon;
    const icon = current.icon || missingIcon;
    if (el.dataset.icon !== icon) img.src = el.dataset.icon = icon;
    el.classList.add("shown");
  }
  if (frame) cancelAnimationFrame(frame);
  tick();
}

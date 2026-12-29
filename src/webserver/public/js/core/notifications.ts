/** How long a notification stays (ms): this, and a little for each character of it. */
const BASE_MS = 5000;
const PER_CHARACTER_MS = 100;
/** How many are shown at once: past it, the oldest goes. */
const SHOWN_MAX = 3;
/** How long the way out takes (ms): the CSS transition of `.game-notification`. */
const LEAVE_MS = 1000;

interface Shown {
  node: HTMLDivElement;
  message: string;
  /** Stays until it is closed or replaced: what the connection is doing. */
  standing: boolean;
  /** What it tells of, when a later one about the same is to take its place. */
  about: string | null;
  timer: number;
}

const shown: Shown[] = [];

/** The open bags stand in the same corner: the notifications go over them, however many slots they have. */
function keepOverBags(container: HTMLElement): void {
  const bags = document.getElementById("inventory");
  if (!bags || typeof ResizeObserver === "undefined") return;
  new ResizeObserver(() => {
    const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ui-scale")) || 1;
    const over = bags.offsetWidth > 0 ? Math.round((window.innerHeight - bags.getBoundingClientRect().top) / zoom) + 8 : 0;
    container.style.setProperty("--over-bags", `${over}px`);
  }).observe(bags);
}

function stack(): HTMLElement | null {
  let container = document.getElementById("game-notifications");
  if (!container && document.body) {
    container = document.createElement("div");
    container.id = "game-notifications";
    container.className = "ui";
    document.body.appendChild(container);
  }
  if (container && !container.hasAttribute("role")) {
    // Read out as they arrive, without taking the player's place on the page.
    container.setAttribute("role", "status");
    container.setAttribute("aria-live", "polite");
    keepOverBags(container);
  }
  return container;
}

/** Takes a notification away: it fades, then closes up, and the ones above it come down. */
function dismiss(entry: Shown): void {
  const index = shown.indexOf(entry);
  if (index === -1) return;
  shown.splice(index, 1);
  window.clearTimeout(entry.timer);
  const node = entry.node;
  // From the height it has to none, so the stack closes up smoothly.
  node.style.height = `${node.offsetHeight}px`;
  void node.offsetHeight;
  node.classList.add("leaving");
  node.style.height = "0px";
  window.setTimeout(() => node.remove(), LEAVE_MS);
}

/** Starts, or starts again, the time a notification has before it closes by itself. */
function lastFor(entry: Shown, ms: number): void {
  window.clearTimeout(entry.timer);
  entry.timer = window.setTimeout(() => dismiss(entry), ms);
}

/** Leaves the game for the page it was entered from: the connection is gone for good. */
function leaveGame(): void {
  if (window.navigator.userAgent === "@Electron/Frostfire-Forge-Client") window.close();
  else window.location.href = "/";
}

/** Closes the notifications that stand until closed (a reconnect's "Connection lost" once it is back). */
export function clearStandingNotifications(): void {
  shown.filter((entry) => entry.standing).forEach(dismiss);
}

export function showNotification(message: string, autoClose: boolean = true, reconnect: boolean = false, fill?: (body: HTMLDivElement) => void, about: string | null = null): void {
  const text = String(message ?? "");
  const lasts = BASE_MS + text.length * PER_CHARACTER_MS;
  if (reconnect) window.setTimeout(leaveGame, lasts);

  const container = stack();
  if (!container) return;

  // The same message again while it is still shown, or news of the same thing (a skill going up while a batch is made): it
  // is shown for its time again, not twice.
  const same = shown.find((entry) => entry.standing === !autoClose && (entry.message === text || (about !== null && entry.about === about)));
  if (same) {
    if (same.message !== text) {
      same.message = text;
      const words = same.node.querySelector<HTMLDivElement>(".game-notification-text")!;
      words.innerText = text;
      fill?.(words);
    }
    if (autoClose) lastFor(same, lasts);
    same.node.classList.remove("again");
    void same.node.offsetHeight;
    same.node.classList.add("again");
    return;
  }
  if (!autoClose) shown.filter((entry) => entry.standing).forEach(dismiss);

  const node = document.createElement("div");
  node.className = "game-notification ui";
  const body = document.createElement("div");
  body.className = "game-notification-text ui";
  body.innerText = text;
  fill?.(body);
  const close = document.createElement("button");
  close.type = "button";
  close.className = "game-notification-close ui";
  close.setAttribute("aria-label", "Dismiss");
  close.textContent = "✕";
  node.append(body, close);

  const entry: Shown = { node, message: text, standing: !autoClose, about, timer: 0 };
  // Anywhere on it closes it: the mark alone is small under a thumb. (words being picked out to copy leave it open)
  node.addEventListener("click", (event) => {
    event.stopPropagation();
    if (event.target !== close && String(window.getSelection() ?? "") !== "") return;
    dismiss(entry);
  });
  // A click on a notification is not a click on the world under it.
  node.addEventListener("mousedown", (event) => event.stopPropagation());

  shown.push(entry);
  container.appendChild(node);
  // Drawn where it starts from, then let in.
  void node.offsetHeight;
  node.classList.add("in");

  if (autoClose) lastFor(entry, lasts);
  // Past the most shown at once, the oldest goes: one that closes by itself before one that stands.
  while (shown.length > SHOWN_MAX) dismiss(shown.find((held) => !held.standing) ?? shown[0]!);
}

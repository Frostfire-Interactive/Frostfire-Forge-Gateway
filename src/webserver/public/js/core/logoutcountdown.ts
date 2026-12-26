// The logout countdown (engine systems/logout.ts): "Logging out in N seconds..." with a Cancel button. While it runs
// the player cannot move, cast or start anything; only Esc or Cancel ends it before the server logs the player out.

export type LogoutMode = "logout" | "character";

/** The packets not sent while logging out: the server refuses them too. */
export const BLOCKED_WHILE_LOGGING_OUT: ReadonlySet<string> = new Set([
  "MOVEXY", "TELEPORTXY", "MOUNT", "HOTBAR", "USE_ITEM", "GATHER", "TILE_USE", "BODY_USE", "ACTIVITY_START", "CRAFT_MAKE",
]);

/** What a node's close after a logout means by the reason it gives (engine socket/logout_runtime.ts), or null for any other close. */
export function logoutCloseMode(reason: string): LogoutMode | null {
  return reason === "Change character" ? "character" : reason === "Player logout" ? "logout" : null;
}

let running: { mode: LogoutMode; endsAt: number } | null = null;
let banner: HTMLDivElement | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;

export function isLoggingOut(): boolean {
  return running !== null;
}

/** Whether a packet is held back because the player is logging out. */
export function blockedWhileLoggingOut(type: unknown): boolean {
  return running !== null && BLOCKED_WHILE_LOGGING_OUT.has(String(type));
}

/** The banner's line for a countdown with `seconds` left. */
export function countdownText(mode: LogoutMode, seconds: number): string {
  const n = Math.max(0, Math.ceil(seconds));
  return `${mode === "character" ? "Switching character" : "Logging out"} in ${n} second${n === 1 ? "" : "s"}...`;
}

function draw(): void {
  if (!running || !banner) return;
  const text = banner.querySelector(".logout-countdown-text");
  if (text) text.textContent = countdownText(running.mode, (running.endsAt - Date.now()) / 1000);
}

/** The server's LOGOUT_COUNTDOWN: shows the banner. `onCancel` sends LOGOUT_CANCEL. */
export function startLogoutCountdown(mode: LogoutMode, seconds: number, onCancel: () => void): void {
  endLogoutCountdown();
  running = { mode: mode === "character" ? "character" : "logout", endsAt: Date.now() + Math.max(0, Number(seconds) || 0) * 1000 };

  banner = document.createElement("div");
  banner.id = "logout-countdown";
  // Styled in game.css (#logout-countdown): the game windows' frame and the pause menu's buttons.
  banner.className = "ui";
  const text = document.createElement("span");
  text.className = "logout-countdown-text ui";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "pause-button pause-button-danger ui";
  cancel.textContent = "Cancel";
  cancel.addEventListener("mousedown", (event) => event.stopPropagation());
  cancel.addEventListener("click", (event) => {
    event.stopPropagation();
    onCancel();
  });
  banner.append(text, cancel);
  document.body.appendChild(banner);
  // Drawn where it starts from, then let in (as the notifications).
  void banner.offsetHeight;
  banner.classList.add("in");
  draw();
  ticker = setInterval(draw, 250);
}

/** The countdown ends: cancelled (by the player or by combat), or the logout happened. */
export function endLogoutCountdown(): void {
  running = null;
  if (ticker) clearInterval(ticker);
  ticker = null;
  banner?.remove();
  banner = null;
}

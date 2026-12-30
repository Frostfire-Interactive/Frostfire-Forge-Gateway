import { sendRequest } from "./socket.js";
import Cache from "./cache.js";
import { drawHead } from "./portrait.js";
import { el } from "./professionparts.js";

/** The reasons a report can give: what the server calls each, what it is called here, and what it covers. */
const CATEGORIES: Array<[string, string, string]> = [
  ["harassment", "Harassment", "Threats, insults or hate"],
  ["spam", "Spam", "Ads or repeated messages"],
  ["cheating", "Cheating", "Hacks, bots or exploits"],
  ["name", "Offensive Name", "The name of the character"],
  ["other", "Other", "Anything else"],
];
/** The most the server keeps of what was typed. */
const DETAILS_MAX = 500;
/** The px of the canvas the player's head is drawn on: that of its art. */
const FACE = 64;

/** Closes the window that is open. */
let close: (() => void) | null = null;

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const made = el("button", className, label);
  made.type = "button";
  made.addEventListener("click", onClick);
  return made;
}

/** The player's head as it looks in the world, once its pictures are loaded. Null for one who is not in sight. */
function face(player: any): HTMLCanvasElement | null {
  if (!player?.layeredAnimation) return null;
  const canvas = Object.assign(el("canvas", "report-face"), { width: FACE, height: FACE });
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  const draw = (): void => {
    ctx.clearRect(0, 0, FACE, FACE);
    if (!drawHead(ctx, player.layeredAnimation, FACE)) requestAnimationFrame(() => { if (canvas.isConnected) draw(); });
  };
  requestAnimationFrame(draw);
  return canvas;
}

/** The window to report a player, in the professions window's format: the reasons on the left, who it is about and what happened on the right. */
export function openReportDialog(username: string): void {
  close?.();
  const player = Array.from(Cache.getInstance().players as Iterable<any>).find((p) => p?.username === username);
  let category = "";

  const popup = el("div", "ui");
  popup.id = "report-window";
  popup.setAttribute("role", "dialog");
  popup.setAttribute("aria-label", "Report Player");

  const closeNow = (): void => {
    popup.remove();
    document.removeEventListener("keydown", onKey, true);
    close = null;
  };
  // Escape closes it wherever the focus is. Seen first, so the game's own Escape (the pause menu) is not opened under it.
  const onKey = (event: KeyboardEvent): void => {
    if (event.code !== "Escape") return;
    event.stopPropagation();
    closeNow();
  };

  const send = button("Send Report", "craft-button", () => {
    if (!category) return;
    sendRequest({ type: "REPORT_PLAYER", data: { username, category, details: details.value.trim() } });
    closeNow();
  });
  // Nothing to send until a reason is picked.
  send.disabled = true;

  const reasons = el("div", "profession-list");
  reasons.setAttribute("role", "radiogroup");
  reasons.setAttribute("aria-label", "Reason");
  reasons.append(el("div", "profession-group", "Reason"));
  const picks = CATEGORIES.map(([key, label, covers]) => {
    const pick = button("", "profession-pick", () => {
      category = key;
      for (const other of picks) other.setAttribute("aria-checked", String(other === pick));
      send.disabled = false;
    });
    pick.setAttribute("role", "radio");
    pick.setAttribute("aria-checked", "false");
    const words = el("span", "profession-words");
    words.append(el("span", "craft-name", label), el("span", "profession-note", covers));
    pick.append(words);
    return pick;
  });
  reasons.append(...picks);

  const about = el("div", "profession-about"), head = el("div", "craft-head"), who = el("div", "profession-words"), picture = face(player);
  who.append(el("div", "profession-title", player?.isGuest ? "Guest" : username.charAt(0).toUpperCase() + username.slice(1)));
  if (player?.stats?.level) who.append(el("div", "profession-rank", `Level ${player.stats.level}`));
  if (picture) head.append(picture);
  head.append(who);
  about.append(head);

  const details = el("textarea");
  details.maxLength = DETAILS_MAX;
  details.placeholder = "Optional";
  details.setAttribute("aria-label", "What happened? (optional)");
  details.spellcheck = false;

  const buttons = el("div", "button-container");
  buttons.append(button("Cancel", "craft-button small", closeNow), send);

  const detail = el("div", "profession-detail");
  detail.append(about, el("div", "profession-group", "What happened"), details, buttons);
  const pages = el("div", "profession-pages");
  pages.append(reasons, detail);

  const x = button("✕", "panel-close", closeNow);
  x.setAttribute("aria-label", "Close");
  popup.append(x, el("h2", "", "Report Player"), pages);

  document.addEventListener("keydown", onKey, true);
  close = closeNow;
  document.body.appendChild(popup);
}

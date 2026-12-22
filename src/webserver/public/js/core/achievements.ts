import { sendRequest } from "./socket.js";
import { rewardText, showEarned, type Earned } from "./achievementpopup.js";

/** One achievement as the server lists it for this player. */
export interface AchievementView {
  id: number;
  name: string;
  description: string;
  icon: string | null;
  type: string;
  count: number;
  progress: number;
  completedAt: number | null;
  rewardItem: string | null;
  rewardQuantity: number;
  rewardMount: string | null;
}

const panel = () => document.getElementById("achievements-container") as HTMLDivElement | null;
const listBox = () => document.getElementById("achievements-list") as HTMLDivElement | null;
const countBox = () => document.getElementById("achievements-count") as HTMLSpanElement | null;
const searchBox = () => document.getElementById("achievements-search") as HTMLInputElement | null;

let held: AchievementView[] = [];
/** The server has answered at least once. */
let loaded = false;
/** An achievement to scroll to and mark once the list asked for arrives (a chat link was clicked). */
let focusId: number | null = null;
/** How long the achievement a chat link points at stays marked. */
const FOCUS_MS = 2000;

export function isAchievementsOpen(): boolean {
  return panel()?.style.display === "flex";
}

export function openAchievements(): void {
  const node = panel();
  if (!node) return;
  node.style.display = "flex";
  node.classList.add("open");
  const search = searchBox();
  if (search) search.value = "";
  render();
  sendRequest({ type: "ACHIEVEMENTS_LIST", data: null });
}

export function closeAchievements(): void {
  const node = panel();
  if (!node) return;
  node.style.display = "none";
  node.classList.remove("open");
}

/** The key: opens it when closed, closes it when open. Whether it is open now. */
export function toggleAchievements(): boolean {
  if (isAchievementsOpen()) closeAchievements();
  else openAchievements();
  return isAchievementsOpen();
}

/** ACHIEVEMENTS: the list as the server has it. */
export function onAchievements(data: any): void {
  held = Array.isArray(data?.achievements) ? data.achievements : [];
  loaded = true;
  render();
  if (focusId !== null) {
    const id = focusId;
    focusId = null;
    reveal(id);
  }
}

export function focusAchievement(id: number): void {
  if (!Number.isFinite(id)) return;
  const open = (window as any).openAchievementsWindow as (() => void) | undefined;
  if (isAchievementsOpen()) {
    reveal(id);
    return;
  }
  focusId = id;
  if (open) open();
  else openAchievements();
}

/** Scrolls the list to an achievement and marks it for FOCUS_MS. Nothing when it is not listed (switched off). */
function reveal(id: number): void {
  const search = searchBox();
  if (search?.value) {
    search.value = "";
    applySearch();
  }
  const target = listBox()?.querySelector<HTMLElement>(`[data-achievement-id="${id}"]`);
  if (!target) return;
  target.scrollIntoView({ block: "center", behavior: "smooth" });
  target.classList.add("focused");
  setTimeout(() => target.classList.remove("focused"), FOCUS_MS);
}

/** How long after the last earn of a burst the list is asked for again: one request, under the server's limit. */
const REFRESH_DELAY_MS = 250;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

/** ACHIEVEMENT_EARNED: the popup, and the list again when the window is open (once, after a burst). */
export function onEarned(data: any): void {
  if (!data || typeof data.name !== "string") return;
  showEarned(data as Earned);
  if (refreshTimer !== null) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    if (isAchievementsOpen()) sendRequest({ type: "ACHIEVEMENTS_LIST", data: null });
  }, REFRESH_DELAY_MS);
}

function div(className: string, text = ""): HTMLDivElement {
  const node = document.createElement("div");
  node.className = `${className} ui`;
  if (text) node.textContent = text;
  return node;
}

function row(a: AchievementView): HTMLDivElement {
  const item = div(a.completedAt ? "achievement-row earned" : "achievement-row");
  item.dataset.achievementId = String(a.id);
  item.dataset.achievementName = a.name;
  item.dataset.achievementDescription = a.description || "";
  const icon = div("achievement-icon");
  if (a.icon) {
    const image = document.createElement("img");
    image.src = a.icon;
    image.alt = "";
    image.draggable = false;
    icon.appendChild(image);
  }
  const body = div("achievement-body");
  // The name, and on the same line at the right when it was earned or, not yet earned, how far along it is.
  const head = div("achievement-head");
  head.appendChild(div("achievement-name", a.name));
  if (a.completedAt) {
    head.appendChild(div("achievement-earned", new Date(Number(a.completedAt)).toLocaleDateString()));
  } else {
    const count = Math.max(1, Number(a.count) || 1);
    const progress = Math.min(Math.max(0, Number(a.progress) || 0), count);
    head.appendChild(div("achievement-earned achievement-progress", `${progress} / ${count}`));
  }
  body.appendChild(head);
  if (a.description) body.appendChild(div("achievement-description", a.description));
  const reward = rewardText(a);
  if (reward) body.appendChild(div("achievement-reward", reward));
  item.append(icon, body);
  return item;
}

/** How many are earned of how many there are. */
function summarize(): void {
  const box = countBox();
  if (!box) return;
  const earned = held.filter((a) => a.completedAt).length;
  box.textContent = loaded && held.length > 0 ? `${earned} / ${held.length} earned` : "";
}

/** Lower case, with underscores read as spaces (as the other windows' searches). */
const plain = (text: string) => text.toLowerCase().replace(/_/g, " ").trim();

/** An empty row: the icon's slot and nothing else, as the spellbook's empty slots. */
function filler(): HTMLDivElement {
  const item = div("achievement-row achievement-filler");
  item.setAttribute("aria-hidden", "true");
  item.append(div("achievement-icon"), div("achievement-body"));
  return item;
}

/** Fills what is left of the page under the rows on show with empty rows, one at a time until the next would make
 * the list scroll (no scrolling to them, and no scrollbar when there is nothing else to scroll to). */
function fill(): void {
  const box = listBox();
  if (!box) return;
  box.querySelectorAll(".achievement-filler").forEach((node) => node.remove());
  if (!isAchievementsOpen() || !loaded) return;
  if (box.scrollHeight > box.clientHeight) return;
  // (a bound only for safety: the page holds a handful)
  for (let i = 0; i < 100; i++) {
    const row = filler();
    box.appendChild(row);
    if (box.scrollHeight > box.clientHeight) {
      row.remove();
      break;
    }
  }
}

/** Shows only the achievements whose name or description holds what is typed, then fills the page again. */
function applySearch(): void {
  const box = listBox();
  if (!box) return;
  const term = plain(searchBox()?.value || "");
  for (const node of Array.from(box.querySelectorAll<HTMLElement>(".achievement-row:not(.achievement-filler)"))) {
    const words = plain(`${node.dataset.achievementName || ""} ${node.dataset.achievementDescription || ""}`);
    node.hidden = term !== "" && !words.includes(term);
  }
  const none = box.querySelector<HTMLElement>(".achievements-none");
  const found = term === "" || box.querySelector(".achievement-row:not(.achievement-filler):not([hidden])");
  if (none) none.hidden = Boolean(found);
  fill();
}

function render(): void {
  const box = listBox();
  if (!box) return;
  box.replaceChildren();
  summarize();
  if (!loaded) return;
  if (held.length === 0) {
    box.appendChild(div("achievements-empty", "No achievements yet."));
    fill();
    return;
  }
  // the server's order (by id): the list does not jump about as one is earned
  for (const a of held) box.appendChild(row(a));
  const none = div("achievements-empty achievements-none", "No achievements found.");
  none.hidden = true;
  box.appendChild(none);
  applySearch();
}

// The search box: as the other windows', Enter leaves it and Escape empties it (or leaves it when already empty);
// neither reaches the game's own keys.
{
  const input = searchBox();
  input?.addEventListener("input", applySearch);
  input?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      input.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (input.value) {
        input.value = "";
        applySearch();
      } else {
        input.blur();
      }
    }
  });
}

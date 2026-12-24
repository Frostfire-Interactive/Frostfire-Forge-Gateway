import { sendRequest, cachedPlayerId } from "./socket.js";
import Cache from "./cache.js";
import { itemFrame } from "./itemframe.js";
import { craftList, onCraftChange } from "./crafting.js";
import { el, needsLine, skillBar } from "./professionparts.js";
import { dropQuestion, nextRankNeeds, practiceLine, professionGroups, recipesOf, startButton, type HeldProfession, type ProfessionsView, type Start } from "./professionrules.js";

// The professions window: a list of the professions the player has, and beside it the one picked: its rank and skill, what
// the next rank asks for, the recipes known for it in the colors of what they still teach, and giving it up. Recipes made
// anywhere are made here; the others say where they are made. What is done anywhere has a button here too.

const cache = Cache.getInstance();

/** The pick of what belongs to no profession. */
const OTHER = 0;

let popup: HTMLDivElement | null = null;
/** The profession shown, by id, or OTHER. */
let picked: number | null = null;
/** The profession the player is asked about giving up. */
let dropping: number | null = null;

/** When the waits held came in (performance.now()). */
let heldSince = 0;
/** The buttons shown of what is done anywhere, to count their waits down on. */
let startsShown: Array<{ start: Start; made: HTMLButtonElement }> = [];

const view = (): ProfessionsView | null => cache.professions;

function button(text: string, className: string, click: () => void): HTMLButtonElement {
  const made = el("button", className, text);
  made.type = "button";
  made.addEventListener("click", click);
  return made;
}

const level = (): number => {
  const me: any = Array.from(cache.players).find((player: any) => player.id === cachedPlayerId);
  return Number(me?.stats?.level) || 1;
};

function countDown(): void {
  for (const { start, made } of startsShown) {
    const { text, can } = startButton(start, performance.now() - heldSince);
    made.textContent = text;
    made.disabled = !can;
  }
}
// (no button is shown while the window is closed)
setInterval(countDown, 500);

/** A button for each activity done anywhere. */
function startButtons(starts: readonly Start[] = []): HTMLElement[] {
  if (!starts.length) return [];
  const row = el("div", "profession-starts");
  startsShown = starts.map((start) => ({ start, made: button("", "craft-button", () => sendRequest({ type: "ACTIVITY_START", data: { activity: start.id } })) }));
  row.append(...startsShown.map(({ made }) => made));
  countDown();
  return [row];
}

export function isProfessionsOpen(): boolean {
  return popup !== null;
}

export function toggleProfessions(): void {
  if (popup) {
    closeProfessions();
    return;
  }
  popup = el("div", "ui");
  popup.id = "professions-window";
  popup.setAttribute("role", "dialog");
  popup.setAttribute("aria-label", "Professions");
  popup.addEventListener("contextmenu", (event) => event.preventDefault());
  document.body.appendChild(popup);
  render();
  // what is held of the materials may have changed since the last time
  sendRequest({ type: "PROFESSIONS_LIST", data: null });
}

export function closeProfessions(): void {
  popup?.remove();
  popup = null;
  dropping = null;
  startsShown = [];
}

/** The player's professions as the server has them now (PROFESSIONS): at login, and when anything of them changed. */
export function setProfessions(data: ProfessionsView): void {
  if (!data || !Array.isArray(data.professions)) return;
  cache.professions = data;
  heldSince = performance.now();
  render();
}

/** One line of the list on the left: a profession with its rank and skill, or what belongs to none. */
function pick(id: number, name: string, held: HeldProfession | null): HTMLButtonElement {
  const made = button("", "profession-pick", () => {
    picked = id;
    dropping = null;
    render();
  });
  made.setAttribute("aria-pressed", String(picked === id));
  const words = el("span", "profession-words");
  words.append(el("span", "craft-name", name));
  if (held) {
    made.append(itemFrame(held.iconUrl, null, 34, ""));
    words.append(el("span", "profession-note", `${held.rank} ${held.skill} / ${held.cap}`.trim()));
  }
  made.append(words);
  return made;
}

/** The professions the player has, by kind, with the room left for more. */
function picker(now: ProfessionsView, other: string | null): HTMLElement {
  const list = el("div", "profession-list");
  for (const group of professionGroups(now)) {
    const title = el("div", "profession-group", group.title);
    if (group.count) title.append(el("span", "", group.count));
    list.append(title, ...group.held.map((held) => pick(held.id, held.name, held)));
    if (group.free > 0) list.append(el("div", "profession-free", `Room for ${group.free} more. Talk to a trainer to learn one.`));
    else if (group.held.length === 0) list.append(el("div", "profession-free", "None yet. Talk to a trainer to learn one."));
  }
  if (other) list.append(el("div", "profession-group", "Other"), pick(OTHER, other, null));
  return list;
}

/** A profession's rank, its skill as a bar, what the next rank asks for, and giving it up. */
function about(profession: HeldProfession): HTMLElement {
  const box = el("div", "profession-about");
  const head = el("div", "craft-head");
  const words = el("div", "profession-words");
  words.append(el("span", "profession-title", profession.name));
  if (profession.rank) words.append(el("span", "profession-rank", profession.rank));
  const practice = practiceLine(profession);
  if (practice) words.append(el("span", "profession-note", practice));
  head.append(itemFrame(profession.iconUrl, null, 46, profession.name), words);
  if (dropping !== profession.id) {
    head.append(button("Give up", "craft-button small", () => {
      dropping = profession.id;
      render();
    }));
  }
  box.append(head);
  if (profession.description) box.append(el("p", "profession-note", profession.description));
  box.append(skillBar(profession, "Skill"));

  if (dropping === profession.id) {
    const buttons = el("div", "button-container");
    buttons.append(
      button("Give it up", "craft-button danger", () => {
        dropping = null;
        sendRequest({ type: "PROFESSION_DROP", data: { professionId: profession.id } });
        render();
      }),
      button("Keep it", "craft-button", () => {
        dropping = null;
        render();
      }),
    );
    box.append(el("p", "profession-question", dropQuestion(profession)), buttons);
    return box;
  }

  const next = nextRankNeeds(profession, level());
  const rank = el("div", "profession-next");
  rank.append(el("span", "", next ? `Next rank: ${next.name}` : "You have every rank there is."));
  const needs = needsLine(next?.needs);
  if (needs) rank.append(needs);
  if (next?.ready) rank.append(el("span", "profession-ready", "A trainer can teach you this now."));
  box.append(rank);
  return box;
}

/** A grey stand-in for a line of text, `width` wide. */
function ghostBar(width: string, className = ""): HTMLElement {
  const bar = el("span", `profession-ghost-bar${className ? ` ${className}` : ""}`);
  bar.style.width = width;
  return bar;
}

/** A grey stand-in for an icon, `size` pixels square. */
function ghostIcon(size: number): HTMLElement {
  const icon = el("span", "profession-ghost-icon");
  icon.style.width = icon.style.height = `${size}px`;
  return icon;
}

/** A stand-in for a line of the list on the left. */
function ghostPick(): HTMLElement {
  const made = el("div", "profession-pick profession-ghost-pick");
  const words = el("span", "profession-words");
  words.append(ghostBar("70%"), ghostBar("45%", "thin"));
  made.append(ghostIcon(34), words);
  return made;
}

/** A stand-in for a recipe. */
function ghostRecipe(nameWidth: string): HTMLElement {
  const row = el("div", "craft-row craft-recipe profession-ghost-row");
  const body = el("div", "craft-body");
  const materials = el("div", "profession-ghost-line");
  materials.append(ghostBar("28%", "thin"), ghostBar("22%", "thin"));
  body.append(ghostBar(nameWidth), materials);
  row.append(ghostIcon(34), body);
  return row;
}

/**
 * The window laid out as it is with a profession, its parts in grey and `title` and `text` where its name and rank go: while the professions
 * load (shimmering) and when the player has none. The left page keeps the real kinds and the room left in each.
 */
function skeleton(now: ProfessionsView | null, title: string, text: string): HTMLElement {
  const list = el("div", "profession-list");
  const groups = now ? professionGroups(now) : [];
  const kinds = [{ title: "Primary", count: "", held: [], free: 1 }, { title: "Secondary", count: "", held: [], free: 1 }];
  for (const group of groups.length ? groups : kinds) {
    const head = el("div", "profession-group", group.title);
    if (group.count) head.append(el("span", "", group.count));
    list.append(head);
    // one stand-in for each profession there is room for
    for (let slot = 0; slot < Math.max(1, group.free); slot++) list.append(ghostPick());
  }

  const about = el("div", "profession-about");
  const head = el("div", "craft-head");
  // the words stand where a profession's name and rank are
  const words = el("div", "profession-words");
  words.setAttribute("role", "status");
  words.append(el("span", "profession-title", title), el("span", "profession-note", text));
  head.append(ghostIcon(46), words);
  const bar = el("div", "profession-bar profession-ghost-skill");
  bar.append(el("span", "", "Skill"));
  about.append(head, ghostBar("90%", "thin"), ghostBar("65%", "thin"), bar);

  const recipes = el("div", "craft-list");
  recipes.append(...["60%", "48%", "66%", "40%", "54%"].map(ghostRecipe));

  const detail = el("div", "profession-detail");
  detail.append(about, el("div", "profession-group", "Recipes"), recipes);
  const pages = el("div", "profession-pages profession-ghost" + (now ? "" : " loading"));
  pages.append(list, detail);
  return pages;
}

function render(): void {
  if (!popup) return;
  const now = view();
  const scrolled = popup.querySelector(".craft-list")?.scrollTop ?? 0;
  startsShown = [];
  const other = recipesOf(now?.recipes ?? [], null), free = now?.starts ?? [], any = other.length + free.length > 0;
  const shown = now?.professions.find((held) => held.id === picked) ?? (picked === OTHER && any ? undefined : now && professionGroups(now).flatMap((group) => group.held)[0]);
  picked = shown?.id ?? OTHER;

  const close = button("✕", "panel-close", closeProfessions);
  close.setAttribute("aria-label", "Close");
  popup.replaceChildren(close, el("h2", "", "Professions"));
  if (!now) {
    popup.append(skeleton(null, "Loading", "Loading your professions."));
    return;
  }
  if (now.professions.length === 0 && !any) {
    popup.append(skeleton(now, "No profession yet", "Talk to a trainer to learn one."));
    return;
  }
  const recipes = shown ? recipesOf(now.recipes, shown.name) : other;
  const list = craftList(recipes, now.countMax, null, "You know no recipe of this profession yet.");
  const title = el("div", "profession-group", shown ? "Recipes" : "Other recipes");
  if (recipes.length > 0) title.append(el("span", "", String(recipes.length)));
  const detail = el("div", "profession-detail");
  if (shown) detail.append(about(shown));
  detail.append(...startButtons(shown ? shown.starts : free));
  if (shown || other.length) detail.append(title, list);
  const pages = el("div", "profession-pages");
  pages.append(picker(now, any ? (free.length ? "Other" : "Other recipes") : null), detail);
  popup.append(pages);
  list.scrollTop = scrolled;
}

onCraftChange(render);

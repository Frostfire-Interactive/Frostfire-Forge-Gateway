import { sendRequest, cachedPlayerId } from "./socket.js";
import { hotbarSaves } from "./ui.js";
import { coinHtml } from "./coins.js";
import { roleOf } from "./partyroles.js";
import { askForTalents, forgetPlan, hasTalents, pointsLine, setTalents, talentPage, widestTree } from "./talenttab.js";
import type { TalentsInfo } from "./talentrules.js";
import { hideItemTooltip } from "./tooltip.js";
import { hasWindow, opensByItself, pickOf, sheetLine, type PartyRole, type SubclassInfo, type SubclassOption } from "./subclasses.js";

// The specialization window, all of it on one page: the subclasses of the player's class by name, what the one looked at
// is with the button that activates it, and its talent tree under that (talenttab.ts). A class whose subclasses have no
// talents has them side by side instead.

let popup: HTMLDivElement | null = null;
let info: SubclassInfo | null = null;
/** The subclass a change to, which costs something, is waiting for its second click. */
let asking: number | null = null;
/** The subclass looked at; null: the player's own. */
let viewed: number | null = null;
/** Whether the server has told of the class's talents. They decide how the window is laid out and how wide it is. */
let told = false;
/** How long an opened window waits for them unseen (ms), before it is shown with what is known. */
const WAIT_MS = 1500;

function el(tag: string, cls: string, text = ""): HTMLElement {
  const made = document.createElement(tag);
  made.className = `${cls} ui`.trim();
  if (text) made.textContent = text;
  return made;
}

function button(cls: string, text: string, onClick: () => void): HTMLButtonElement {
  const made = el("button", cls, text) as HTMLButtonElement;
  made.type = "button";
  made.addEventListener("click", onClick);
  return made;
}

export const isSubclassesOpen = (): boolean => popup !== null;

/** Whether the window can be opened: until then its key does nothing at all. */
export const canOpenSubclasses = (): boolean => hasWindow(info);

export function closeSubclasses(): void {
  if (!popup) return;
  popup.remove();
  popup = null;
  asking = null;
  viewed = null;
  forgetPlan();
  hideItemTooltip();
}

export function toggleSubclasses(): void {
  if (popup) return closeSubclasses();
  if (!canOpenSubclasses()) return;
  popup = el("div", "") as HTMLDivElement;
  popup.id = "subclass-window";
  popup.setAttribute("role", "dialog");
  popup.setAttribute("aria-label", "Specialization");
  popup.addEventListener("contextmenu", (event) => event.preventDefault());
  // Not seen before its layout is known, or it would change its size as the talents arrive.
  if (!told) {
    const waiting = popup;
    waiting.style.visibility = "hidden";
    window.setTimeout(() => { waiting.style.visibility = ""; }, WAIT_MS);
  }
  document.body.appendChild(popup);
  askForTalents();
  render();
}

function activate(id: number): void {
  if (!info) return;
  if (pickOf(info, id) === "change" && info.changeCost > 0 && asking !== id) {
    asking = id;
    return render();
  }
  asking = null;
  hotbarSaves.changing((Number(info.activateSeconds) || 0) * 1000);
  sendRequest({ type: "CHOOSE_SUBCLASS", data: { id } });
  render();
}

/** The foot of a page: how the player stands with it, or the button that activates it, with the question before a change that costs. */
function foot(option: SubclassOption): HTMLElement {
  const made = el("div", "subclass-pick"), kind = pickOf(info!, option.id);
  if (kind === "current") made.append(el("span", "subclass-active", "Active"));
  else if (asking === option.id) {
    const price = el("span", "subclass-cost");
    price.innerHTML = coinHtml(info!.changeCost);
    const question = el("span", "subclass-note", "Change for ");
    question.append(price, "?");
    made.append(question, button("craft-button", "Confirm", () => activate(option.id)), button("craft-button small", "Cancel", () => { asking = null; render(); }));
  } else made.append(button("craft-button subclass-activate", "Activate", () => activate(option.id)));
  return made;
}

function page(option: SubclassOption): HTMLElement {
  const made = el("section", "subclass-page");
  made.dataset.subclass = String(option.id);
  if (option.id === info!.current) made.classList.add("current");
  const about = el("div", "subclass-about");
  about.append(el("div", "subclass-title", option.name));
  if (option.role) about.append(el("div", "subclass-role", option.role));
  if (option.description) about.append(el("p", "subclass-text", option.description));
  made.append(about, foot(option));
  return made;
}

/** The subclasses by name, the one looked at marked, and the points the player has left. */
function names(shown: SubclassOption): HTMLElement {
  const row = el("div", "talent-head"), all = el("div", "talent-trees");
  for (const option of info!.options) {
    const pick = button("talent-tree", option.name, () => {
      viewed = option.id;
      asking = null;
      render();
    });
    pick.setAttribute("aria-pressed", String(option === shown));
    if (option.id === info!.current) {
      pick.classList.add("current");
      pick.setAttribute("aria-label", `${option.name}, active`);
    }
    all.append(pick);
  }
  row.append(all, el("div", "talent-points"));
  return row;
}

/** What the subclass looked at is: always as high, so that the window keeps its size from one to the next. */
function strip(shown: SubclassOption): HTMLElement {
  const made = el("p", "subclass-strip");
  if (shown.role) made.append(el("strong", "", shown.role), "\u2003");
  made.append(shown.description);
  return made;
}

function render(): void {
  if (!popup || !info) return;
  const across = popup.querySelector(".subclass-pages")?.scrollLeft ?? 0;
  const shown = info.options.find((o) => o.id === viewed) ?? info.options.find((o) => o.id === info!.current) ?? info.options[0];
  const down = popup.dataset.shown === String(shown.id) ? popup.querySelector(".talent-scroll")?.scrollTop ?? 0 : 0;
  const close = button("panel-close", "\u2715", closeSubclasses);
  close.setAttribute("aria-label", "Close");
  hideItemTooltip();
  popup.replaceChildren(close, el("h2", "", "Specialization"));
  popup.dataset.shown = String(shown.id);
  popup.style.setProperty("--pages", String(info.options.length));
  popup.style.setProperty("--tree", `${widestTree()}px`);
  popup.classList.toggle("talents", hasTalents());
  if (hasTalents()) {
    const head = names(shown), points = head.querySelector(".talent-points")!;
    popup.append(head, strip(shown), talentPage(shown.id, info.className, foot(shown), () => { points.textContent = pointsLine(shown.id); }));
    const tree = popup.querySelector(".talent-scroll");
    if (tree) tree.scrollTop = down;
    return;
  }
  const row = el("div", "subclass-pages");
  row.append(...info.options.map(page));
  popup.append(row);
  row.scrollLeft = across;
}

/** TALENTS: the trees of the class, and what the player has of them. */
export function onTalents(data: TalentsInfo | null): void {
  setTalents(data);
  told = true;
  if (popup) popup.style.visibility = "";
  render();
}

/** SUBCLASS: null for a class that has none. */
export function onSubclass(data: SubclassInfo | null): void {
  const before = info;
  info = data && Array.isArray(data.options) && data.options.length > 0 ? data : null;
  // (the question no longer stands once the server has said something new)
  asking = null;
  if (before?.current !== info?.current) viewed = null;
  // Another class has other trees. Asked for before the window is opened, so that it opens as it stays.
  if (before?.className !== info?.className) told = false;
  if (!told && canOpenSubclasses()) askForTalents();
  if (!canOpenSubclasses()) closeSubclasses();
  if (opensByItself(before, info)) (window as any).openSubclassWindow?.();
  render();
  showSheetClass();
}

/** What the server said the player inspected last is, and whose that is. */
let inspected: { id: string; role: PartyRole | undefined } | null = null;

/** Someone's character window opens (INSPECTPLAYER). */
export function inspectClass(id: unknown, role: PartyRole | null | undefined): void {
  inspected = { id: String(id), role: role ?? undefined };
  showSheetClass();
}

/** The subclass and class of whoever the character window shows. */
export function showSheetClass(): void {
  const sheet = document.getElementById("stat-screen");
  const line = document.getElementById("stats-screen-class");
  if (!sheet || !line) return;
  const id = sheet.getAttribute("data-id"), isOwn = id === String(cachedPlayerId);
  // (a party member's role is sent again when it changes)
  const role = roleOf(document.getElementById("stats-screen-username-label")?.textContent) ?? (inspected?.id === id ? inspected.role : undefined);
  line.textContent = sheetLine(isOwn, info, role);
  line.hidden = !line.textContent;
}

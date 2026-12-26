import { config } from "../web/global.js";
import { coinHtml } from "./coins.js";
import { sendRequest } from "./socket.js";
import {
  allowedPicks, columnsOf, gateLeft, headingsOf, isFull, isOpen, linesOf, rankLine, samePicks, shapeOf, spent, takesBack, tooltipLines, withoutPoint, withPoint,
  type TalentNodeView, type TalentPicks, type TalentsInfo, type TalentTreeView,
} from "./talentrules.js";
import { setupTextTooltip } from "./tooltip.js";

// The talent tree in the Specialization window (subclasswindow.ts): that of the subclass looked at, with points planned in
// the one the player has until they are applied. The server decides what a build is.

/** The room over the first row for its heading. */
const HEADING_Y = 18;
const SVG = "http://www.w3.org/2000/svg";

let info: TalentsInfo | null = null;
/** The build being planned in the player's own tree. */
let plan: TalentPicks = {};
/** What the server last said they have in it. */
let saved: TalentPicks = {};
/** A build that costs something is waiting for its second click. */
let asking = false;
/** The talent a finger picked: what a tooltip says stands under the tree, with buttons. */
let touched: { id: string; option: number } | null = null;

const isTouch = (): boolean => window.matchMedia("(hover: none) and (pointer: coarse)").matches;
/** A cell of the tree, with room for a finger on a touch screen. The talents in them are sized in css/game.css. */
const cell = (): { x: number; y: number } => (isTouch() ? { x: 76, y: 72 } : { x: 54, y: 46 });
const missing = (): string => `${config.ASSET_SERVER_URL}/icon?name=missing_icon`;

function el(tag: string, cls: string, text = ""): HTMLElement {
  const made = document.createElement(tag);
  made.className = `${cls} ui`.trim();
  if (text) made.textContent = text;
  return made;
}
function button(cls: string, text: string, onClick: () => void, disabled = false): HTMLButtonElement {
  const made = el("button", cls, text) as HTMLButtonElement;
  made.type = "button";
  made.disabled = disabled;
  made.addEventListener("click", onClick);
  return made;
}

const own = (): TalentTreeView | undefined => info?.trees.find((t) => t.id === info!.current);
const picksOf = (tree: TalentTreeView): TalentPicks => (tree === own() ? plan : tree.picks);

/** Whether the class has any tree. */
export const hasTalents = (): boolean => !!info && info.trees.length > 0;
/** How wide the widest tree is, for the width of the window. */
export const widestTree = (): number => Math.max(0, ...(info?.trees ?? []).map((t) => columnsOf(t).count)) * cell().x;
/** The points not planned yet. */
const pointsLeft = (): number => (own() ? Math.max(0, info!.points - spent(plan)) : 0);

/** The points left in words, for the subclass the player has; nothing for another. */
export function pointsLine(id: number): string {
  if (!info || own()?.id !== id) return "";
  if (info.points === 0) return `Your first talent point comes at level ${info.level}.`;
  return `${pointsLeft()} of ${info.points} ${info.points === 1 ? "point" : "points"} left`;
}

export function askForTalents(): void {
  sendRequest({ type: "TALENTS", data: null });
}

/** TALENTS. What was being planned stays, as far as the tree still allows it. */
export function setTalents(data: TalentsInfo | null): void {
  const before = info?.current;
  info = data && Array.isArray(data.trees) ? data : null;
  const tree = own();
  asking = false;
  touched = null;
  if (!tree || before !== info!.current || samePicks(plan, saved)) plan = tree?.picks ?? {};
  else plan = allowedPicks(tree, plan, info!.points);
  saved = tree?.picks ?? {};
}

/** The window was closed: what was not applied is dropped. */
export function forgetPlan(): void {
  plan = own()?.picks ?? {};
  asking = false;
  touched = null;
}

/** What draws the parts of the page again after a click, without making the pictures anew. */
let paints: Array<() => void> = [];
let changed: () => void = () => {};

function set(next: TalentPicks): void {
  plan = next;
  asking = false;
  for (const paint of paints) paint();
  changed();
}

function apply(): void {
  const tree = own();
  if (!tree || !info || samePicks(plan, tree.picks)) return;
  if (takesBack(tree.picks, plan) && info.changeCost > 0 && !asking) {
    asking = true;
    for (const paint of paints) paint();
    return;
  }
  asking = false;
  sendRequest({ type: "APPLY_TALENTS", data: { id: tree.id, picks: plan } });
}

function nodeOf(tree: TalentTreeView, node: TalentNodeView, x: number, y: number): HTMLElement {
  const shape = shapeOf(node), mine = tree === own();
  const box = el("div", `talent talent-${shape}`);
  box.dataset.talent = node.id;
  box.style.left = `${x}px`;
  box.style.top = `${y}px`;
  const badge = el("span", "talent-rank");
  // (a press hides the tooltip: it comes back with what the click made of the talent)
  const again = (pick: HTMLElement, event: MouseEvent) => pick.dispatchEvent(new MouseEvent("mouseenter", { clientX: event.clientX, clientY: event.clientY }));
  const halves = node.options.map((option, i) => {
    const pick = button("talent-pick", "", () => {
      if (isTouch()) {
        touched = { id: node.id, option: i };
        for (const paint of paints) paint();
      } else if (mine) set(withPoint(tree, plan, node.id, i, info!.points));
    });
    const face = document.createElement("img");
    face.alt = "";
    face.draggable = false;
    face.src = option.icon || missing();
    face.addEventListener("error", () => { if (face.src !== missing()) face.src = missing(); });
    pick.append(face);
    pick.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      if (mine && !isTouch()) set(withoutPoint(tree, plan, node.id));
      again(pick, event);
    });
    pick.addEventListener("click", (event) => { if (event.detail > 0) again(pick, event); });
    setupTextTooltip(pick, () => {
      const picks = picksOf(tree), [rank, taken] = picks[node.id] ?? [0, i];
      return { name: option.name, type: rankLine(tree, picks, node, i), text: tooltipLines(node, i, taken === i ? rank : 0) };
    });
    box.append(pick);
    return pick;
  });
  box.append(badge);
  paints.push(() => {
    const picks = picksOf(tree), [rank, taken] = picks[node.id] ?? [0, -1];
    const open = isOpen(tree, picks, node);
    box.classList.toggle("taken", rank > 0);
    box.classList.toggle("full", rank >= node.ranks);
    box.classList.toggle("open", mine && open && rank < node.ranks && pointsLeft() > 0);
    box.classList.toggle("closed", !rank && !open);
    badge.textContent = `${rank}/${node.ranks}`;
    badge.hidden = node.ranks === 1;
    halves.forEach((half, i) => {
      half.classList.toggle("picked", rank > 0 && taken === i);
      half.classList.toggle("other", rank > 0 && taken !== i);
      half.setAttribute("aria-label", `${node.options[i].name}, ${rank > 0 && taken === i ? `rank ${rank} of ${node.ranks}` : open ? "can be learned" : "not open yet"}`);
    });
  });
  return box;
}

function treeOf(tree: TalentTreeView, className: string): HTMLElement {
  const { x: across, y: down } = cell(), { first, count } = columnsOf(tree), rows = Math.max(...tree.nodes.map((n) => n.row));
  const x = (column: number) => (column - first + 0.5) * across, headings = headingsOf(info!.trees, tree);
  const over = headings.length ? HEADING_Y : 0, y = (row: number) => (row - 0.5) * down + over;
  const field = el("div", "talent-field");
  field.style.width = `${count * across}px`;
  field.style.height = `${rows * down + over}px`;
  const lines = document.createElementNS(SVG, "svg");
  lines.setAttribute("class", "talent-lines");
  lines.setAttribute("width", String(count * across));
  lines.setAttribute("height", String(rows * down + over));
  for (const { from, to } of linesOf(tree)) {
    const line = document.createElementNS(SVG, "line");
    for (const [key, value] of [["x1", x(from.column)], ["y1", y(from.row)], ["x2", x(to.column)], ["y2", y(to.row)]] as const) line.setAttribute(key, String(value));
    lines.append(line);
    paints.push(() => {
      const picks = picksOf(tree), lit = isFull(picks, from);
      line.setAttribute("class", lit && picks[to.id] ? "taken" : lit ? "lit" : "");
    });
  }
  field.append(lines);
  for (const gate of tree.gates) {
    if (gate.row > rows) continue;
    const bar = el("div", "talent-gate"), said = el("span", "");
    bar.style.top = `${(gate.row - 1) * down + over}px`;
    bar.append(said);
    field.append(bar);
    paints.push(() => {
      const left = gateLeft(tree, picksOf(tree), gate);
      bar.classList.toggle("open", left === 0);
      said.textContent = left ? `${left} more` : "";
      said.hidden = left === 0;
    });
  }
  for (const { shared, from, to, row } of headings) {
    const heading = el("div", "talent-heading", shared ? className : tree.name);
    heading.style.left = `${(x(from) + x(to)) / 2}px`;
    heading.style.top = `${y(row) - down / 2 + 3}px`;
    field.append(heading);
  }
  field.append(...tree.nodes.map((n) => nodeOf(tree, n, x(n.column), y(n.row))));
  return field;
}

/** On a touch screen: what the tooltip says, and buttons in place of the mouse's. */
function aboutTouched(tree: TalentTreeView): HTMLElement {
  const box = el("div", "talent-about");
  paints.push(() => {
    const node = touched && tree.nodes.find((n) => n.id === touched!.id), option = touched?.option ?? 0;
    box.hidden = !node;
    if (!node) return;
    const picks = picksOf(tree), [rank, taken] = picks[node.id] ?? [0, option], mine = tree === own();
    const words = el("div", "talent-about-words");
    words.append(el("strong", "", node.options[option].name), el("span", "subclass-note", rankLine(tree, picks, node, option)), el("span", "talent-about-text", tooltipLines(node, option, taken === option ? rank : 0)));
    box.replaceChildren(words);
    if (!mine) return;
    const more = withPoint(tree, plan, node.id, option, info!.points), less = withoutPoint(tree, plan, node.id);
    box.append(button("craft-button", "Learn", () => set(more), more === plan), button("craft-button small", "Take back", () => set(less), less === plan));
  });
  return box;
}

function foot(tree: TalentTreeView): HTMLElement {
  const made = el("div", "talent-foot");
  paints.push(() => {
    const same = samePicks(plan, tree.picks);
    if (asking) {
      const price = el("span", "subclass-cost"), question = el("span", "subclass-note", "Change your talents for ");
      price.innerHTML = coinHtml(info!.changeCost);
      question.append(price, "?");
      made.replaceChildren(question, button("craft-button", "Confirm", apply), button("craft-button small", "Cancel", () => set(plan)));
      return;
    }
    made.replaceChildren(
      button("craft-button subclass-activate", "Apply", apply, same),
      button("craft-button small", "Undo", () => set(tree.picks), same),
      button("craft-button small", "Reset", () => set({}), spent(plan) === 0),
    );
  });
  return made;
}

/** The tree of the subclass. Under it are the buttons for the points when it is the player's own, and `pick` (what activates it)
    when it is another. `onChange`: the points left are others now. */
export function talentPage(id: number, className: string, pick: HTMLElement, onChange: () => void): HTMLElement {
  paints = [];
  changed = onChange;
  if (touched && !info?.trees.some((t) => t.id === id && t.nodes.some((n) => n.id === touched!.id))) touched = null;
  const made = el("div", "talent-page"), tree = info?.trees.find((t) => t.id === id);
  onChange();
  if (!tree) {
    made.append(el("span", "subclass-note", "No talents."), pick);
    return made;
  }
  const scroll = el("div", "talent-scroll");
  scroll.append(treeOf(tree, className));
  made.append(scroll, aboutTouched(tree));
  const others = el("div", "talent-foot");
  others.append(pick);
  made.append(tree === own() ? foot(tree) : others);
  for (const paint of paints) paint();
  return made;
}

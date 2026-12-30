import { headFrame, placePicture, type Spot } from "./battlepictures.js";
import { count, objectiveText } from "./battlescore.js";
import type { BossMark } from "./worldmapdata.js";

/** What the battlegrounds' window is made of, outside a battle (battleground.ts) and in one (battlepages.ts): the professions window's parts. */

export interface Objective { kind: string; count: number; worth: number; every: number; x: number; y: number; head: BossMark["sprite"] }
/** What a battleground is about. */
export interface Details {
  id: number; name: string; description: string; teamSize: number; reinforcements: number;
  sides: Array<{ name: string; color: string }>; map: { name: string; width: number; height: number } | null; objectives: Objective[];
}

export const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = `${className} ui`;
  if (text) node.textContent = text;
  return node;
};
export function button(text: string, onClick: () => void, className: string): HTMLButtonElement {
  const node = element("button", className, text);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}
export const heading = (text: string, side = ""): HTMLElement => {
  const line = element("div", "profession-group", text);
  if (side) line.append(element("span", "", side));
  return line;
};
/** The seal of a side, in its color. */
export function seal(color: string): HTMLElement {
  const node = element("span", "finder-seal battle-seal");
  node.style.backgroundColor = color;
  return node;
}

/** Where a battleground's picture is taken: at its first objective, or in the middle of its map. */
export const groundSpot = (one: { map: Details["map"]; objectives: Spot[] }): Spot => one.objectives[0] ?? { x: (one.map?.width ?? 0) / 2, y: (one.map?.height ?? 0) / 2 };
export const groundPicture = (one: Details, size: number): HTMLElement => placePicture(one.map, groundSpot(one), size);

/** The head of a page: a picture, a title over two lines, and what can be done. `counts`: the last line is the clock's. */
export function pageHead(one: Details | null, [title, rank, note]: [string, string, string], act: HTMLElement | null, counts = false): HTMLElement {
  const head = element("div", "craft-head"), words = element("div", "profession-words");
  words.append(element("span", "profession-title", title), element("span", "profession-rank", rank), element("span", counts ? "profession-note battle-line" : "profession-note", note));
  if (one) head.append(groundPicture(one, 56));
  head.append(words);
  if (act) head.append(act);
  return head;
}

function objectiveRow(ground: Details, one: Objective): HTMLElement {
  const row = element("div", "craft-row craft-recipe"), body = element("div", "craft-body"), [name, words] = objectiveText(one);
  body.append(element("span", "craft-name", name), element("span", "profession-note", words));
  row.append(one.head ? headFrame(one.head, 34) : placePicture(ground.map, one, 34), body);
  return row;
}
/** What there is to fight for. */
export function objectiveList(one: Details): HTMLElement {
  const list = element("div", "craft-list");
  list.append(...one.objectives.map((each) => objectiveRow(one, each)));
  return list;
}
export const reinforcementsOf = (one: Details): string => `${count(one.reinforcements, "reinforcement", "reinforcements")} a side`;

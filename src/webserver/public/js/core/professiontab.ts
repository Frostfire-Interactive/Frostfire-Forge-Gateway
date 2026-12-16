import type { Field } from "./toolfields.js";
import { button, card, el, icon, iconButton, searchBox, tag, thumb, titleCount } from "./toolkit.js";
import { areaNote, type ActivityLimits, type ActivityView, type AreaLimits, type AreaView, type Built, type RuleLimits, type RuleView } from "./activityrules.js";
import type { SheetUrl } from "./animationpreview.js";
import type { SectionList, SectionRow } from "./professionsections.js";
import { COLORS, KINDS, type Gains, type ItemOptions, type KindId, type Known, type Limits, type Profession, type SkillProfession, type StationSpot } from "./professioneditorrules.js";

// What the parts of the profession editor have in common: the data the server sends, what a part says about its records,
// and the form of a skill gain, which professions, recipes and rule sets have.

export interface Material { item: string; quantity: number | string }
export interface RecipeView {
  id: number; name: string; station: string; materials: Material[]; result_item: string; result_quantity: number;
  profession_id: number | null; required_skill: number; learned_by: "known" | "skill" | "trainer" | "item"; train_cost: number; colors: Gains | null;
  tools: string[]; craft_ms: number; xp: number; xp_gray: boolean;
  /** The activity it is made by. Null: crafting as it was at first. */
  activity_id: number | null;
  result_sellable: boolean; result_binding: string; recipe_items: string[];
}
export interface StationKind { id: string; label: string; sprite: string | null; size: number; maps: string[] }
export type ProfessionView = Profession & { id: number; activities: number[]; trainers: string[]; players: number };
export interface Picture { name: string; image: string | null }

export interface EditorData extends Omit<Known, "professions" | "stationKinds" | "limits">, Omit<Built, "professions" | "defaults" | "limits"> {
  here: string;
  recipes: RecipeView[];
  stations: StationSpot[];
  stationKinds: StationKind[];
  professions: ProfessionView[];
  activities: ActivityView[];
  rules: RuleView[];
  /** The gathering areas of every map. Not `readyAreas`: none can be saved. */
  areas: AreaView[];
  readyAreas: boolean;
  /** The animations a step can play, and the character to show them on. */
  animations: Array<{ value: string; label: string }>;
  character: { body: SheetUrl | null; head: SheetUrl | null };
  /** The texts of an activity, with what each says when it is left empty. */
  activityTexts: Array<{ key: string; text: string }>;
  items: string[];
  /** The icon of every item that has one. */
  itemIcons: Record<string, string>;
  /** How the items that do not sell, or bind, do so: every other item sells and does not bind. */
  itemOptions: ItemOptions[];
  consumables: string[];
  sprites: Picture[];
  icons: Picture[];
  primaryMax: number;
  defaults: { ranks: Profession["ranks"]; gains: Gains; areaSize: number };
  limits: Limits & { activity: ActivityLimits; rule: RuleLimits; area: AreaLimits };
}

/** The open page, as a part draws its record on it: what the window (professioneditorbridge.ts) does for all of them. */
export interface Page {
  data: EditorData;
  error(path: string): string | undefined;
  /** A field of the record. `after` runs once it has changed, before the page is drawn again. */
  field(field: Field, path: string, target: object, after?: () => void): HTMLElement;
  /** Something was added, moved or taken out: the page is drawn again. Problems under `clear` are for places that are others now. */
  changed(clear?: string): void;
  /** Opens a record of any part, or a new one with no id, asking first when there are changes that are not saved. */
  open(kind: KindId, id: number | string | null, preset?: Record<string, unknown>, section?: string): void;
  /** Asks the server for something that is neither a save nor a delete. `done` once it did, with the id of what it made. */
  act(packet: string, data: object, done: (id: number) => void, said?: string): void;
  /** Shows the open record as the server has it now. */
  reopen(said: string): void;
  /** The tab of the record in view, when it has tabs (Tab.sections). */
  section: string;
  send(message: object): void;
  /** Draws the page again when no record changed. */
  redraw(): void;
  /** Says what is wrong with the record: by field, else in words. */
  refuse(fields: Record<string, string>, errors?: string[]): void;
  /** Which placed station was touched last: the game marks it. */
  picked: number | null;
}

/** `fixed`: it cannot be deleted. */
export interface Row { id: number | string; name: string; note: string; search: string; image?: string | null; tags?: HTMLElement[]; fixed?: boolean }

/** One part of the editor: its records in the list, and the form of one. */
export interface Tab {
  kind: KindId;
  rows(data: EditorData): Row[];
  /** The record of an id as it is edited, or null when there is none. */
  draftOf(id: number | string, data: EditorData): any;
  blank(data: EditorData, preset?: Record<string, unknown>): any;
  /** The name a record goes by, and the id it has (null: not saved yet). */
  nameOf(draft: any): string;
  idOf(draft: any): number | string | null;
  imageOf?(draft: any, data: EditorData): string | null;
  validate(draft: any, data: EditorData): Record<string, string>;
  /** The tabs of a record too large for one page, the one a field is on, and what is put after them. */
  sections?(draft: any, data: EditorData): Array<{ id: string; label: string }>;
  sectionOf?(path: string): string;
  afterSections?(draft: any, page: Page): HTMLElement | null;
  /** It is no record, only a place for others: it is not saved or deleted. */
  fixed?(draft: any): boolean;
  /** Makes a new one in its own way, in place of an empty page. */
  create?(page: Page): void;
  /** `done`: what is added to "Saved" and "Deleted" once the server did it. */
  save: { packet: string; data(draft: any): object; done?: string };
  remove?: { packet: string; warning(draft: any): string[]; done?: string };
  render(main: HTMLElement, draft: any, page: Page): void;
  /** What it does in the game, a line each. */
  summary(draft: any, data: EditorData): string[];
  /** More beside the form than the summary. */
  aside?(aside: HTMLElement, draft: any, page: Page): void;
  /** What the page says while none is open. */
  idle: string;
  /** A line under the list. */
  foot?(data: EditorData): string;
  /** Why nothing of this part can be saved, if it cannot. */
  blocked?(data: EditorData): string | null;
  /** The field a new record starts in, when it is not its name. */
  newField?: string;
  /** A new record was opened; any record changed; the open one was saved or left. */
  added?(page: Page): void;
  edited?(draft: any, page: Page): void;
  left?(page: Page): void;
  /** What the game answered this part: where the admin stands ("standing"), a preview ("preview") or its refusal ("result"). */
  message?(msg: any, draft: any, page: Page): void;
}

export const lower = (value: unknown): string => String(value ?? "").toLowerCase();
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export const named = (names: string[]) => names.map((name) => ({ value: name, label: name }));

/** Every item, with its picture. */
export const itemChoices = (data: EditorData) => () => data.items.map((name) => ({ value: name, label: name, image: data.itemIcons[name] ?? null }));

export const professionNamed = <P extends SkillProfession>(data: { professions: P[] }, id: unknown): P | undefined =>
  id === null || id === undefined || id === "" ? undefined : data.professions.find((profession) => profession.id === Number(id));

/** The choices of a profession field; `none` is what having none is called. */
export const professionChoices = (data: { professions: SkillProfession[] }, none?: string) => () =>
  [...(none === undefined ? [] : [{ value: "", label: none }]), ...data.professions.map((profession) => ({ value: profession.id ?? "", label: profession.name }))];

export const pictureOf = (pictures: Picture[], name: string | null): string | null =>
  (name && pictures.find((picture) => lower(picture.name) === lower(name))?.image) || null;

/** The pictures of the asset server to pick from, or none of them. */
export const pictureChoices = (pictures: Picture[]) => () =>
  [{ value: "", label: "None" }, ...pictures.map((picture) => ({ value: picture.name, label: picture.name, image: picture.image }))];

/** A problem of a whole part of the page, not of one field. */
export function problem(parent: HTMLElement, message: string | undefined): void {
  if (!message) return;
  const said = el("p", "tl-field-error");
  said.setAttribute("role", "alert");
  said.append(icon("alert", 13), el("span", "", message));
  parent.appendChild(said);
}

export function grid(parent: HTMLElement, columns: 2 | 3 = 2): HTMLElement {
  const fields = el("div", `tl-fields tl-fields-${columns}`);
  parent.appendChild(fields);
  return fields;
}

/** Room for a list of entries, or of the rows of one form, one under the other. */
export function stack(parent: HTMLElement): HTMLElement {
  const box = el("div", "tl-stack");
  parent.appendChild(box);
  return box;
}

/** One entry of a list: where its fields go, with the button that takes it out beside them. */
export function entry(parent: HTMLElement, columns: 2 | 3, label: string, onRemove: () => void): HTMLElement {
  const box = el("div", "tl-entry");
  parent.appendChild(box);
  const fields = grid(box, columns);
  box.appendChild(iconButton("trash", `Remove ${label}`, onRemove, { danger: true, size: 15 }));
  return fields;
}

/** A line of a list: what it is, more on it, and what can be done with it. */
export function line(parent: HTMLElement, title: string, note: string, ...controls: HTMLElement[]): void {
  const row = el("div", "tl-row");
  const words = el("div", "tl-row-words");
  words.append(el("span", "tl-row-title", title), el("span", "tl-row-note", note));
  row.appendChild(words);
  if (controls.length) {
    const box = el("div", "tl-row-controls");
    box.append(...controls);
    row.appendChild(box);
  }
  parent.appendChild(row);
}

/** The gathering areas that go by a rule set, as a list shows them. */
export const areaRows = (data: EditorData, ruleId: number): SectionRow[] =>
  data.areas.filter((area) => area.rule_id === ruleId).map((area) => ({ id: area.id, name: area.item, item: area.item, note: areaNote(area, data), off: !area.enabled }));

/** A list gets a search field from this many on. */
const SEARCH_FROM = 12;

/** The records of one kind inside a profession, each with a button that opens it, and one that makes another. */
export function renderList(main: HTMLElement, list: SectionList, page: Page): void {
  const part = card(main, list.title, list.lead), { noun, icon: fallback } = KINDS.find((kind) => kind.id === list.kind)!;
  titleCount(part.root, list.rows.length);
  const add = button(list.add, () => page.open(list.kind, null, list.preset), { icon: "plus", small: true, tip: list.wait });
  add.disabled = !!list.wait;
  part.tools.appendChild(add);
  if (list.also) {
    const { add: label, preset } = list.also, other = button(label, () => page.open(list.kind, null, preset), { icon: "plus", small: true, tip: list.wait });
    other.disabled = !!list.wait;
    part.tools.appendChild(other);
  }
  const body = stack(part.body), rows = el("div", "tl-rows");
  const draw = (wanted = "") => {
    rows.replaceChildren();
    for (const held of list.rows.filter((one) => !wanted || lower(`${one.name} ${one.note}`).includes(wanted))) {
      const open = button("Open", () => page.open(list.kind, held.id), { small: true });
      open.setAttribute("aria-label", `Open the ${noun} ${held.name}`);
      line(rows, held.name, held.note, ...(held.off ? [tag("Off")] : []), open);
      rows.lastElementChild!.prepend(thumb((held.item && page.data.itemIcons[held.item]) || null, { fallback }));
    }
    if (!rows.childElementCount) rows.appendChild(el("p", "tl-why", wanted ? "Nothing matches that search." : list.wait ?? list.empty));
  };
  if (list.rows.length >= SEARCH_FROM) {
    const search = searchBox(`Search ${list.title.toLowerCase()}`, (value) => draw(lower(value).trim()));
    body.appendChild(search.root);
  }
  draw();
  body.appendChild(rows);
}

const COLOR_NAMES: Record<(typeof COLORS)[number], string> = { orange: "Orange", yellow: "Yellow", green: "Green", gray: "Gray" };

/** What the form of a skill gain needs of the page it is on. */
export type GainPage = Pick<Page, "field"> & { data: { professions: SkillProfession[] } };

/** The skill a try gives in each color, as four rows. `holder[key]` is edited. */
export function renderGains(parent: HTMLElement, page: GainPage, holder: any, key: string): void {
  const rows = stack(parent);
  for (const color of COLORS) {
    const gain = holder[key][color], at = `${key}.${color}`;
    const row = grid(rows, 3);
    row.dataset.color = color;
    if (color === "orange") row.appendChild(page.field({ key: "from", label: "Orange begins", type: "readonly" }, `${at}.from`, { from: "At the required skill" }));
    else row.appendChild(page.field({ key: "after", label: `${COLOR_NAMES[color]} begins`, type: "number", min: 0, step: 1, unit: "skill past it" }, `${at}.after`, gain));
    row.appendChild(page.field({ key: "chance", label: "Chance to gain", type: "number", min: 0, max: 100, step: 1, unit: "%" }, `${at}.chance`, gain));
    row.appendChild(page.field({ key: "points", label: "Points", type: "number", min: 0, step: 1 }, `${at}.points`, gain));
  }
}

/** The switch between the profession's skill gain and its own, and the form of its own. */
export function renderOwnGains(parent: HTMLElement, page: GainPage, draft: any, noun: string): void {
  const rows = stack(parent);
  rows.appendChild(page.field({
    key: "own_colors", label: "Its own skill gain", type: "switch", rerender: true, hint: `Off: this ${noun} gives skill as its profession says.`,
  }, "own_colors", draft, () => {
    const profession = professionNamed(page.data, draft.profession_id);
    if (!draft.own_colors && profession) draft.colors = clone(profession.gains);
  }));
  if (draft.own_colors) renderGains(rows, page, draft, "colors");
}

import { areaErrors, areaNote, areaPacket, areaSummary, blankArea, isObject, ruleChoices } from "./activityrules.js";
import { clone, grid, itemChoices, lower, type Page, type Tab } from "./professiontab.js";
import { button, card, count, el } from "./toolkit.js";

// A gathering area: a circle on a map where an activity can be done, by one rule set; or an object: one node on an exact
// spot, which is an area with no radius. A new one is put where the admin
// stands. The nodes it would have can be drawn in the game (professioneditor.ts) before it is saved, on the map they are on.

/** The preview in the game: whether it is drawn, what the server said of it, and the redraw waiting for typing to pause. */
const preview = { drawn: false, note: "", timer: null as ReturnType<typeof setTimeout> | null };

function forgetRedraw(): void {
  if (preview.timer) clearTimeout(preview.timer);
  preview.timer = null;
}

function hidePreview(page: Page): void {
  forgetRedraw();
  preview.drawn = false;
  page.send({ type: "clearPreview" });
}

const isHere = (draft: any, page: Page) => lower(draft.map) === lower(page.data.here);
const askPreview = (draft: any, page: Page): void =>
  page.send({ type: "request", packet: "PROFESSION_EDITOR_PREVIEW_AREA", data: areaPacket(draft), icon: page.data.itemIcons[draft.item] ?? null });

function togglePreview(draft: any, page: Page): void {
  if (preview.drawn) {
    hidePreview(page);
    return page.redraw();
  }
  const errors = areaErrors(draft, page.data);
  if (Object.keys(errors).length > 0) page.refuse(errors);
  else askPreview(draft, page);
}

export const areasTab: Tab = {
  kind: "areas",
  idle: "Pick an area or object in the profession it is of.",
  newField: "rule_id",
  rows: (data) => data.areas.map((area) => ({ id: area.id, name: area.item, note: areaNote(area, data), search: area.item })),
  blocked: (data) => (data.readyAreas ? null : "The gathering_areas table could not be made when the game server started, so areas cannot be saved. The server log says why."),
  draftOf(id, data) {
    const area = data.areas.find((held) => held.id === id);
    return area ? clone(area) : null;
  },
  blank: (data, preset) => blankArea(data, preset),
  nameOf: (draft) => (draft.item ? `${draft.item} ${isObject(draft) ? "object" : "area"}` : ""),
  idOf: (draft) => draft.id,
  imageOf: (draft, data) => data.itemIcons[draft.item] ?? null,
  validate: areaErrors,
  save: { packet: "PROFESSION_EDITOR_SAVE_AREA", data: areaPacket, done: "Its nodes spawn now." },
  remove: { packet: "PROFESSION_EDITOR_DELETE_AREA", warning: () => ["This cannot be undone.", "Its nodes disappear from the world at once."], done: "Its nodes are gone." },

  added: (page) => page.send({ type: "whereAmI" }),
  left: hidePreview,

  // The preview shows the settings it was asked with: asked for again once typing pauses. Half-typed ones leave the last one drawn.
  edited(draft, page) {
    if (!preview.drawn) return;
    forgetRedraw();
    preview.timer = setTimeout(() => {
      preview.timer = null;
      if (Object.keys(areaErrors(draft, page.data)).length === 0) askPreview(draft, page);
    }, 250);
  },

  message(msg, draft, page) {
    if (!draft) return;
    if (msg.type === "standing") {
      // One there is stays on its map.
      if (draft.id !== null && lower(msg.map) !== lower(draft.map)) return;
      draft.map = msg.map;
      draft.x = Math.round(Number(msg.x));
      draft.y = Math.round(Number(msg.y));
      page.changed();
    } else if (msg.type === "preview") {
      preview.drawn = true;
      preview.note = msg.note ?? `${count(Number(msg.count) || 0, "node")} drawn in the game, where they would stand.`;
      page.redraw();
    } else if (msg.type === "result") {
      // a preview the server refused
      hidePreview(page);
      page.refuse(msg.fields ?? {}, msg.errors);
    }
  },

  render(main, draft, page) {
    const { data } = page, l = data.limits.area, here = isHere(draft, page), object = isObject(draft);
    const number = (parent: HTMLElement, key: string, label: string, min: number, max: number, unit?: string, more: object = {}) =>
      parent.appendChild(page.field({ key, label, type: "number", min, max, step: 1, unit, ...more }, key, draft));

    const what = card(main, "What is done here", "The rule set says who can do it, how, and what it gives");
    if (draft.rule_id) what.tools.appendChild(button("Open the rule set", () => page.open("rules", Number(draft.rule_id)), { small: true }));
    const rules = ruleChoices(data);
    grid(what.body).appendChild(page.field({
      key: "rule_id", label: "Rule set", type: "select", wide: true, rerender: true, options: () => [...(draft.rule_id ? [] : [{ value: "", label: "Pick one" }]), ...rules],
      hint: rules.length ? undefined : "There is none yet. They are made in a profession, under its activity.",
    }, "rule_id", draft));

    const look = grid(card(main, "Shown as", "Whose picture and name stand in the world").body);
    look.appendChild(page.field({ key: "item", label: "Item", type: "asset", fallback: "box", searchFirst: true, rerender: true, assets: itemChoices(data) }, "item", draft));
    number(look, "size", "Size", l.sizeMin, l.sizeMax, "px", { hint: "The longest side of its picture. The other side keeps its proportion." });

    const place = card(main, "Where", `${object ? "A spot" : "A circle"} on ${draft.map}, in px from its top left`);
    if (here || draft.id === null) place.tools.append(button("Use my position", () => page.send({ type: "whereAmI" }), { icon: "pin", kind: "quiet" }));
    const where = grid(place.body), shape = { shape: object ? "object" : "area" };
    where.appendChild(page.field({
      key: "shape", label: "What it is", type: "segmented", wide: true, rerender: true, options: () => [{ value: "area", label: "An area" }, { value: "object", label: "An object" }],
      hint: object ? "One of them, on exactly this spot." : "Several of them, anywhere a player can walk in the circle.",
    }, "shape", shape, () => {
      const { radius, max_nodes } = blankArea(data, { object: shape.shape === "object" });
      Object.assign(draft, { radius, max_nodes });
    }));
    number(where, "x", "X", 0, l.coordinateMax, "px");
    number(where, "y", "Y", 0, l.coordinateMax, "px");
    if (!object) number(where, "radius", "Radius", l.radiusMin, l.radiusMax, "px");

    const rate = grid(card(main, object ? "Once it is used" : "Spawn rate", object ? "Whether it goes, and how soon it is back" : "How many stand at once, and how soon one that was used grows back").body);
    if (!object) number(rate, "max_nodes", "Nodes at once", 1, l.nodesMax, undefined, { wide: true });
    rate.appendChild(page.field({ key: "stays", label: "Stays after use", type: "switch", wide: true, rerender: true, hint: "On: everyone can use it over and over. The activity's wait says how soon." }, "stays", draft));
    if (!draft.stays) {
      number(rate, "respawn_min_s", object ? "Back at the soonest after" : "Shortest regrow", 0, l.respawnMax, "s");
      number(rate, "respawn_max_s", object ? "And at the latest after" : "Longest regrow", 0, l.respawnMax, "s");
    }
    rate.appendChild(page.field({ key: "enabled", label: "On", type: "switch", wide: true }, "enabled", draft));

    const seen = card(main, "Preview", `${object ? "Where it will stand" : "How dense it will look"}, drawn in the game for you only`);
    if (here) seen.tools.append(button(preview.drawn ? "Hide preview" : "Preview", () => togglePreview(draft, page), { kind: preview.drawn ? "quiet" : "primary" }));
    if (!here) seen.body.appendChild(el("p", "tl-why", `Go to ${draft.map} to see it in the game.`));
    else if (preview.drawn) seen.body.appendChild(el("p", "tl-why", preview.note));
  },

  summary: areaSummary,
};

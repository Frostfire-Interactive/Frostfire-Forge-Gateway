import { activityDraft, activityErrors, activityOf, activityPacket, activitySummary, canFail, lineStep, plainStep, textsOf, timingStep, whereHeld, withWhere, type ActivityView } from "./activityrules.js";
import { animationPreview } from "./animationpreview.js";
import { listsUnder, sectionId } from "./professionsections.js";
import { entry, grid, itemChoices, line, problem, renderList, stack, type Page, type Tab } from "./professiontab.js";
import { timingPreview } from "./timingpreview.js";
import { button, card, confirmDialog, el, iconButton, openDialog, subcard, tag } from "./toolkit.js";

// The Activities part: how a profession is done. What it needs, the steps a player goes through, what comes of it and what
// they are told. A profession has one or more, and what each kind of spot gives is a rule set of its own.

const WHERE: Record<ActivityView["where"], string> = { world: "In the world", tiles: "On tiles", creatures: "On dead creatures", station: "At stations", anywhere: "Anywhere" };

/** What is said of each text, in the order they are shown. `{...}` in one is filled in for the player. */
const TEXTS: Record<string, string> = {
  gone: "It is gone already", far: "The player is too far away", dead: "The player is dead", stunned: "The player is stunned", moving: "The player moved", combat: "The player is in combat",
  full: "The bags are full", lost: "Another player was faster", failed: "It went wrong", profession: "The profession is missing: {profession}", skill: "The skill is too low: {profession}, {skill}",
  unready: "The tile has no rule set yet", missed: "It was not reeled in in time", strayed: "The player walked too far from the line", stowed: "The tool was put away: {tool}",
  unknown: "The player does not know the recipe", place: "It is made at another station: {station}", trading: "The player is trading",
  tool: "The tool is missing: {tool}", uses: "An item it uses up is missing: {item}", level: "The level is too low: {level}", nothing: "It gave nothing", broke: "The tool broke: {tool}",
  waiting: "It is too soon to do it again: {time}", unlooted: "The creature has loot left", notyours: "Others killed the creature", bare: "The spot was used up",
};

/** What some of them are about at one of the places. */
const TEXTS_AT: Partial<Record<ActivityView["where"], Record<string, string>>> = {
  station: { gone: "There is no such recipe", far: "The player is too far from the station: {station}", uses: "A material is missing: {item}" },
  creatures: { unready: "No rule set is for the creature" },
  anywhere: { unready: "No rule set is for the place" },
};

/** Whether the texts are unfolded, kept while the window is open. */
let textsOpen = false;

export const activitiesTab: Tab = {
  kind: "activities",
  idle: "Pick an activity from the list on the left, or make a new one.",
  rows: (data) => data.activities.map((activity) => ({
    id: activity.id, name: activity.name, search: `${activity.name} ${activity.verb}`, note: activity.used_by.length ? activity.used_by.join(", ") : "No profession has it", tags: activity.where === "world" ? [] : [tag(WHERE[activity.where])],
  })),
  draftOf(id, data) {
    const activity = activityOf(data, id);
    return activity ? activityDraft(activity) : null;
  },
  blank: () => null,
  create: (page) => pickActivity(page, null),
  nameOf: (draft) => String(draft.name ?? ""),
  idOf: (draft) => draft.id,
  validate: activityErrors,
  save: { packet: "PROFESSION_EDITOR_SAVE_ACTIVITY", data: activityPacket, done: "The next try goes by it." },
  remove: { packet: "PROFESSION_EDITOR_DELETE_ACTIVITY", warning: () => ["This cannot be undone.", "One that something still goes by is not deleted: you are told which."] },

  render(main, draft, page) {
    const { data } = page;
    renderGeneral(main, draft, page);
    if (draft.where === "creatures") renderBody(main, draft, page);
    if (draft.where === "tiles") renderSpots(main, draft, page);
    renderSteps(main, draft, page);
    renderUses(main, draft, page);
    renderEndings(main, draft, page);
    renderTexts(main, draft, page);

    const users = card(main, "Professions", "Which professions have it. A change here is for all of them");
    const rows = el("div", "tl-rows");
    for (const profession of data.professions.filter((one) => one.activities.includes(draft.id))) line(rows, profession.name, "", button("Open", () => page.open("professions", profession.id), { small: true }));
    if (!rows.childElementCount) users.body.appendChild(el("p", "tl-why", "None yet. Add it with + Activity on a profession."));
    users.body.appendChild(rows);
    for (const list of listsUnder(data, draft as ActivityView)) renderList(main, list, page);
  },

  summary: activitySummary,
};

function renderGeneral(main: HTMLElement, draft: any, page: Page): void {
  const { data } = page, limits = data.limits.activity, station = draft.where === "station";
  const part = card(main, "Activity", "What it is called, and what it takes to begin");
  if (draft.builtin) {
    part.tools.appendChild(button("Reset to default", async () => {
      const sure = await confirmDialog({ title: `Reset ${draft.name}?`, body: ["Its steps, texts and everything else on this page go back to how they were at first. It keeps its name.", "What is under it stays as it is."], okLabel: "Reset it" });
      if (sure) page.act("PROFESSION_EDITOR_RESET_ACTIVITY", { id: draft.id }, () => page.reopen(`${draft.name} is as it was at first.`));
    }, { icon: "undo", kind: "quiet", small: true }));
  }
  const fields = grid(part.body);
  fields.appendChild(page.field({ key: "name", label: "Name", type: "text", maxLength: limits.name, hint: "Must be unique." }, "name", draft));
  fields.appendChild(page.field({ key: "verb", label: "Verb", type: "text", maxLength: limits.verb, hint: "Put into the texts: \"You are too far away to mine that.\"" }, "verb", draft));
  const held = whereHeld(draft, data);
  fields.appendChild(held
    ? page.field({ key: "said", label: "Where it is done", type: "readonly", hint: held }, "where", { said: WHERE[draft.where as ActivityView["where"]] })
    : page.field({
      key: "where", label: "Where it is done", type: "segmented", rerender: true, wide: true, hint: draft.moved ?? "In areas or on objects, on marked tiles, on creatures that were killed, at stations by recipes, or from the professions window.",
      options: () => Object.entries(WHERE).map(([value, label]) => ({ value, label })),
    }, "where", draft, () => Object.assign(draft, withWhere(draft, draft.where))));
  if (draft.where === "anywhere") {
    const own = data.rules.filter((rule) => rule.activity_id === draft.id);
    fields.appendChild(page.field({
      key: "usual", label: "Usual rule set", type: "select", options: () => [{ value: "", label: "None: only in zones with one" }, ...own.map((rule) => ({ value: rule.id, label: rule.name }))],
      hint: own.length ? "What it goes by where no zone has a rule set for it." : "It has no rule set yet. Save it, and make one below.",
    }, "usual", draft));
  } else if (!station) fields.appendChild(page.field({ key: "reach", label: "Reach", type: "number", min: 1, max: limits.reach, step: 1, unit: "px", hint: "How far away the player may stand." }, "reach", draft));
  fields.appendChild(page.field({ key: "level", label: "Character level needed", type: "number", min: 0, max: limits.level, step: 1, hint: "0: any." }, "level", draft));
  if (!station) fields.appendChild(page.field({
    key: "tool", label: "Tool", type: "segmented", rerender: true, hint: "Which tools will do is picked in each rule set.",
    options: () => [{ value: "none", label: "None" }, { value: "hand", label: "In hand" }, { value: "bags", label: "In the bags" }],
  }, "tool", draft));
  fields.appendChild(page.field({ key: "peace", label: "Not while in combat", type: "switch" }, "peace", draft));
}

/** What only one done on dead creatures asks. Which creatures is in its rule sets. */
function renderBody(main: HTMLElement, draft: any, page: Page): void {
  const { stays } = page.data.limits.activity;
  const fields = grid(card(main, "Dead creatures", "Which ones is picked in each rule set").body);
  fields.appendChild(page.field({
    key: "who", label: "Who may", type: "segmented", hint: "Those who killed it: the player or group that has a right to its loot.",
    options: () => [{ value: "anyone", label: "Anyone" }, { value: "group", label: "Those who killed it" }],
  }, "body.who", draft.body));
  fields.appendChild(page.field({ key: "stays", label: "A body stays for it at least", type: "number", min: 0, max: stays / 1000, step: 5, unit: "seconds", hint: "After its loot is taken, or when it had none." }, "body.stays", draft.body));
  fields.appendChild(page.field({ key: "looted", label: "Only once its loot is taken", type: "switch" }, "body.looted", draft.body));
  fields.appendChild(page.field({ key: "goes", label: "The body is gone after a success", type: "switch", hint: "Off: it stays its time, for what else can be done on it." }, "body.goes", draft.body));
}

/** What only one done on tiles asks. Which tiles is marked in the map editor. */
function renderSpots(main: HTMLElement, draft: any, page: Page): void {
  const { rests, around } = page.data.limits.activity;
  const fields = grid(card(main, "Spots", "Which tiles it is done on is marked in the map editor").body);
  fields.appendChild(page.field({
    key: "rests", label: "A used spot stays bare for", type: "number", min: 0, max: rests / 1000, step: 5, unit: "seconds", hint: "Only for the player who used it, and only when it gave something. 0: it is never used up.",
  }, "spots.rests", draft.spots));
  fields.appendChild(page.field({ key: "around", label: "With all within", type: "number", min: 0, max: around, step: 8, unit: "px", hint: "So that something drawn with several tiles is used up whole. 0: only that tile." }, "spots.around", draft.spots));
}

function renderSteps(main: HTMLElement, draft: any, page: Page): void {
  const { data } = page, limits = data.limits.activity, steps: any[] = draft.steps, station = draft.where === "station";
  const part = stack(card(main, "Steps", "What the player goes through, one after the other").body);
  problem(part, page.error("steps"));
  const move = (from: number, to: number) => {
    steps.splice(to, 0, ...steps.splice(from, 1));
    page.changed("steps");
  };
  steps.forEach((step, index) => {
    const at = `steps.${index}`;
    const line = step.kind === "line", timing = step.kind === "timing", title = () => (line ? "Line and reel" : step.text || `Step ${index + 1}`);
    const box = subcard({ title: title(), lead: `Step ${index + 1}`, wrong: ["kind", "ms", ...Object.keys(step)].some((key) => page.error(`${at}.${key}`)) });
    const up = iconButton("arrowUp", `Move step ${index + 1} up`, () => move(index, index - 1), { size: 15 });
    const down = iconButton("arrowDown", `Move step ${index + 1} down`, () => move(index, index + 1), { size: 15 });
    up.disabled = index === 0;
    down.disabled = index === steps.length - 1;
    up.dataset.keep = `${at}.up`;
    down.dataset.keep = `${at}.down`;
    box.tools.append(up, down, iconButton("trash", `Remove step ${index + 1}`, () => {
      steps.splice(index, 1);
      page.changed("steps");
    }, { danger: true, size: 15 }));
    const fields = grid(box.body);
    problem(box.body, page.error(`${at}.kind`));
    if (line) renderLine(fields, step, at, page);
    else if (timing) renderTiming(fields, step, at, page, () => { box.title.textContent = title(); });
    else {
      fields.appendChild(page.field({ key: "text", label: "What the cast bar says", type: "text", maxLength: limits.text, hint: station ? "{recipe} is what is made." : undefined }, `${at}.text`, step, () => { box.title.textContent = title(); }));
      if (station) fields.appendChild(page.field({ key: "recipe_time", label: "As long as the recipe says", type: "switch", rerender: true }, `${at}.recipe_time`, step));
      if (!step.recipe_time) fields.appendChild(page.field({ key: "seconds", label: "How long it takes", type: "number", min: 0.1, max: limits.ms / 1000, step: 0.5, unit: "seconds" }, `${at}.ms`, step));
    }
    const offered = data.animations.some((one) => one.value === step.animation) || !step.animation ? data.animations : [...data.animations, { value: step.animation, label: `${step.animation} (gone)` }];
    fields.appendChild(page.field({
      key: "animation", label: "Animation", type: "select", asText: true, rerender: true, hint: "From the character's own sheet. What a player wears that has no frames for it is shown casting.",
      options: () => [{ value: "", label: "None" }, ...offered],
    }, `${at}.animation`, step));
    fields.appendChild(animationPreview(data.character, step.animation));
    if (!line && !timing) fields.appendChild(page.field({ key: "still", label: "Moving breaks it off", type: "switch" }, `${at}.still`, step));
    // anywhere there is nothing to turn to
    if (draft.where !== "anywhere") fields.appendChild(page.field({ key: "face", label: "The player turns to it", type: "switch" }, `${at}.face`, step));
    part.appendChild(box.root);
  });
  if (steps.length < limits.steps) {
    const add = (step: object) => {
      steps.push(step);
      page.changed();
    };
    // a new bar is like the last one
    const last = steps.filter((step) => (step.kind ?? "cast") === "cast").at(-1), plain = plainStep();
    const bar = last ? { ...plain, text: last.recipe_time ? plain.text : last.text, seconds: last.seconds, animation: last.animation, still: last.still, face: last.face } : plain;
    part.appendChild(button("Add cast bar", () => add(bar), { icon: "plus", add: true }));
    part.appendChild(button("Add timing bar", () => add(timingStep()), { icon: "plus", add: true }));
    if (draft.where === "tiles" && !steps.some((step) => step.kind === "line")) part.appendChild(button("Add line and reel", () => add(lineStep()), { icon: "plus", add: true }));
  }
}

/** A line cast on tiles: how long until a bite, to react and to reel in. */
function renderLine(fields: HTMLElement, step: any, at: string, page: Page): void {
  const limits = page.data.limits.activity;
  const time = (key: string, label: string, hint: string) =>
    fields.appendChild(page.field({ key, label, type: "number", min: 0, max: limits.ms / 1000, step: 0.5, unit: "seconds", hint }, `${at}.${key}`, step));
  time("bite_from", "A bite comes after", "At the soonest.");
  time("bite_to", "And at the latest after", "Somewhere between the two, at random.");
  time("react", "Time to react", "To begin reeling in after a bite.");
  fields.appendChild(page.field({ key: "walk", label: "How far the player may walk", type: "number", min: 0, max: limits.walk, step: 1, unit: "px", hint: "Further from where they cast, the line is taken in." }, `${at}.walk`, step));
  time("reel_from", "Reeling in takes at least", "However well it is done.");
  time("reel_to", "It gets away after", "When it is not reeled in by then.");
}

/** A bar with a marker to press in its zone. */
function renderTiming(fields: HTMLElement, step: any, at: string, page: Page, named: () => void): void {
  const limits = page.data.limits.activity;
  const number = (key: string, label: string, min: number, max: number, unit: string | undefined, hint: string, by = 1) =>
    fields.appendChild(page.field({ key, label, type: "number", min, max, step: by, unit, hint }, `${at}.${key}`, step));
  fields.appendChild(page.field({ key: "text", label: "What the bar says", type: "text", maxLength: limits.text, wide: true }, `${at}.text`, step, named));
  number("hits", "Hits needed", 1, limits.hits, undefined, "The zone moves after each.");
  number("misses", "Misses allowed", 0, limits.misses, undefined, "One more, and the try fails.");
  number("zone", "Width of the zone", 1, 100, "%", "Of the whole bar.");
  number("cross", "The marker crosses in", 0.1, limits.ms / 1000, "seconds", "From one end to the other.", 0.1);
  number("round", "Time for each press", 0.5, limits.ms / 1000, "seconds", "Nothing pressed by then is a miss.", 0.5);
  fields.appendChild(timingPreview(step, limits));
}

function renderUses(main: HTMLElement, draft: any, page: Page): void {
  const limits = page.data.limits.activity;
  const part = stack(card(main, "Used up", draft.where === "station" ? "What every craft takes from the bags, beside its materials" : "What every try takes from the bags, also when it fails").body);
  problem(part, page.error("uses"));
  (draft.uses as any[]).forEach((used, index) => {
    const row = entry(part, 2, `item ${index + 1}`, () => {
      draft.uses.splice(index, 1);
      page.changed("uses");
    });
    row.appendChild(page.field({ key: "item", label: `Item ${index + 1}`, type: "asset", assets: itemChoices(page.data), fallback: "box", searchFirst: true }, `uses.${index}.item`, used));
    row.appendChild(page.field({ key: "quantity", label: "How many", type: "number", min: 1, max: limits.quantity, step: 1 }, `uses.${index}.quantity`, used));
  });
  if (draft.uses.length === 0) part.appendChild(el("p", "tl-why", "Nothing."));
  if (draft.uses.length < limits.uses) {
    part.appendChild(button("Add item", () => {
      draft.uses.push({ item: "", quantity: 1 });
      page.changed();
    }, { icon: "plus", add: true }));
  }
}

function renderEndings(main: HTMLElement, draft: any, page: Page): void {
  const limits = page.data.limits.activity, station = draft.where === "station", asks = draft.tool !== "none" && !station;
  const fails = canFail(draft);
  const lead = !station ? "How often a try fails is set in each rule set" : fails ? "A recipe fails only when the timing bar does" : "A recipe does not fail, unless it has a timing bar";
  const fields = grid(card(main, "What comes of it", lead).body);
  for (const [key, label] of [["success", "When it succeeds"], ["failure", "When it fails"]] as const) {
    if (key === "failure" && !fails) continue;
    fields.appendChild(page.field({
      key: "message", label: `${label}, say`, type: "text", maxLength: limits.text, wide: asks, hint: key === "success" ? "Empty: nothing. {item} is what it gave." : "Empty: the text for \"It went wrong\" below.",
    }, `${key}.message`, draft[key]));
    fields.appendChild(page.field({ key: "wait", label: `${label}, seconds until the next try`, type: "number", min: 0, max: limits.wait / 1000, step: 1, unit: "seconds", hint: "0: at once." }, `${key}.wait`, draft[key]));
    if (asks) fields.appendChild(page.field({ key: "tool_chance", label: `${label}, the tool breaks`, type: "number", min: 0, max: 100, step: 1, unit: "%" }, `${key}.tool_chance`, draft[key]));
  }
}

function renderTexts(main: HTMLElement, draft: any, page: Page): void {
  const { data } = page, can = textsOf(draft.where, draft.steps), at = TEXTS_AT[draft.where as ActivityView["where"]];
  const texts = data.activityTexts.filter(({ key }) => can.includes(key));
  const wrong = texts.some(({ key }) => page.error(`texts.${key}`));
  const box = subcard({
    title: "What players are told", lead: "When it cannot be done, or goes wrong. {verb} is the verb above", open: textsOpen || wrong, wrong,
    onToggle: () => {
      textsOpen = !textsOpen;
      page.redraw();
    },
  });
  if (textsOpen || wrong) {
    const body = stack(box.body), fields = grid(body);
    for (const { key, text } of texts) fields.appendChild(page.field({ key, label: at?.[key] ?? TEXTS[key] ?? key, type: "text", maxLength: data.limits.activity.text, placeholder: text }, `texts.${key}`, draft.texts));
    body.appendChild(el("p", "tl-why", "One left empty says what it said at first."));
  }
  main.appendChild(box.root);
}

/** Picks what a new activity starts from: for a profession, or on its own (null). Opens what came of it. */
export function pickActivity(page: Page, profession: { id: number; name: string; activities: number[] } | null): void {
  const { data } = page;
  const dialog = openDialog(profession ? `Add an activity to ${profession.name}` : "New activity");
  const add = (from: object, said: string) => {
    dialog.close();
    page.act("PROFESSION_EDITOR_ADD_ACTIVITY", { profession_id: profession?.id ?? null, ...from }, (id) => {
      if (profession) page.open("professions", profession.id, undefined, sectionId(id));
      else page.open("activities", id);
    }, said);
  };
  const group = (title: string, lead: string, rows: Array<[string, string, HTMLElement]>) => {
    if (rows.length === 0) return;
    const box = el("div", "tl-rows");
    for (const [name, about, control] of rows) line(box, name, about, control);
    card(dialog.body, title, lead).body.appendChild(box);
  };
  const about = (activity: ActivityView) => [WHERE[activity.where], activity.used_by.length ? `used by ${activity.used_by.join(", ")}` : "not used yet"].join(" · ");
  if (profession) {
    group("Use one there is", "A change to it is for every profession that has it", data.activities.filter((activity) => !profession.activities.includes(activity.id)).map((activity) =>
      [activity.name, about(activity), button("Use", () => add({ from: "existing", activity_id: activity.id }, `${profession.name} has ${activity.name} now.`), { small: true })]));
  }
  group("Start from a copy", profession ? `Its own from then on: it plays the same until you change it. The copy is only ${profession.name}'s` : "It plays the same until you change it",
    data.activities.map((activity) => [activity.name, about(activity), button("Copy", () => add({ from: "copy", activity_id: activity.id }, `Copied ${activity.name}.`), { small: true })]));
  group("Start afresh", "", [
    ...([["gathering", "Gathering", "One cast of a second in the world, standing still"], ["fishing", "Fishing", "A line and reel, on tiles"], ["crafting", "Crafting", "A cast as long as the recipe says, at stations"]] as const).map(([original, name, about]): [string, string, HTMLElement] =>
      [`${name}, as it was at first`, about, button("Start", () => add({ from: "original", original }, "Added it."), { small: true })]),
    ["Blank", "One step, and nothing else asked for", button("Start", () => add({ from: "blank" }, "Added it."), { small: true })],
  ]);
}

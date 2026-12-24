import { badSkill, checkGains, gainsOf, type Errors, type Gains, type SkillProfession } from "./professioneditorrules.js";

// Activities, rule sets and gathering areas as the profession editor edits them: what one is, what a save sends, what is
// wrong with it, and what it does in plain words. The server runs the same checks and is the one that counts.

/** `wait`: ms before the next try. */
export interface Ending { message: string; tool_chance: number; wait: number }
export type Where = "world" | "tiles" | "creatures" | "station" | "anywhere";
/** A cast bar, for a time of its own or that of the recipe made; a line cast on tiles; or a timing bar to hit. Times in ms. */
export type StepView =
  | { kind: "cast"; text: string; ms: number; recipe_time?: boolean; still: boolean; animation: string | null; face: boolean }
  | { kind: "line"; animation: string | null; face: boolean; bite_from: number; bite_to: number; react: number; reel_from: number; reel_to: number; walk: number }
  | { kind: "timing"; text: string; animation: string | null; face: boolean; zone: number; cross: number; hits: number; misses: number; round: number };
/** What only one done on dead creatures asks. `stays` in ms. */
export interface BodyRules { looted: boolean; who: "anyone" | "group"; stays: number; goes: boolean }
/** What only one done on tiles asks: how long (ms) a used spot stays bare for that player, and how far (px) around it. */
export interface SpotRules { rests: number; around: number }
/** `usual`: the rule set one done anywhere goes by where no zone has one for it. `used_by`: the professions that have it. */
export interface ActivityView {
  id: number; name: string; builtin: "gathering" | "fishing" | "crafting" | null; where: Where; verb: string; reach: number;
  tool: "none" | "hand" | "bags"; uses: Array<{ item: string; quantity: number }>; level: number; peace: boolean; steps: StepView[];
  success: Ending; failure: Ending; texts: Record<string, string>; body: BodyRules; spots: SpotRules; usual: number | null; used_by: string[];
}
export interface Give { item: string; chance: number; min: number; max: number; skill: number }
/** The dead creatures a rule set is for: those of a type between two levels, and those picked by name (their ids). */
export interface CreatureRules { types: Array<{ type: string; from: number; to: number }>; named: number[] }
/** A creature to pick, with the levels it can have. */
export interface CreatureChoice { id: number; name: string; type: string; from: number; to: number }
/** `areas` and `tiles`: how many gathering areas and marked tiles go by it; `zones`: which zones, each with its map; `usual`: the activities it is the usual one of. */
export interface RuleView {
  id: number; name: string; activity_id: number; profession_id: number | null; required_skill: number; tools: string[]; gives: Give[]; pick: "one" | "each";
  fail_chance: number; fail_until: number; colors: Gains | null; xp: number; xp_gray: boolean; areas: number; tiles: number; zones: string[]; usual: string[];
  creatures: CreatureRules; skill_per_level: number;
}
export interface AreaView {
  id: number; map: string; x: number; y: number; radius: number; size: number; item: string; rule_id: number | null; max_nodes: number;
  respawn_min_s: number; respawn_max_s: number; enabled: boolean;
  /** It stays once it was used. */
  stays: boolean;
}
export interface ActivityLimits { name: number; verb: number; text: number; steps: number; ms: number; reach: number; walk: number; uses: number; quantity: number; level: number; wait: number; stays: number; rests: number; around: number; hits: number; misses: number }
export interface RuleLimits { name: number; gives: number; tools: number; quantity: number; xp: number; chanceMin: number; types: number; creatures: number; perLevel: number }
export interface AreaLimits { radiusMin: number; radiusMax: number; sizeMin: number; sizeMax: number; nodesMax: number; respawnMax: number; coordinateMax: number }

/** What the rules here ask of the editor's data. */
export interface Built {
  here: string;
  professions: Array<SkillProfession & { activities: number[] }>;
  activities: ActivityView[];
  rules: RuleView[];
  /** The gathering areas of every map. */
  areas: AreaView[];
  creatures: CreatureChoice[];
  items: string[];
  animations: Array<{ value: string; label: string }>;
  defaults: { gains: Gains; areaSize: number };
  limits: { activity: ActivityLimits; rule: RuleLimits; area: AreaLimits };
}

const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const same = (a: unknown, b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
const text = (value: unknown) => String(value ?? "").trim();
const lower = (value: unknown) => text(value).toLowerCase();
/** A field left empty is no number, not 0. */
const numberOf = (value: unknown) => (value === null || value === undefined || value === "" ? NaN : Number(value));
const professionOf = <P extends SkillProfession>(data: { professions: P[] }, id: unknown): P | undefined =>
  (id === null || id === undefined || id === "" ? undefined : data.professions.find((one) => one.id === Number(id)));
export const activityOf = (data: Pick<Built, "activities">, id: unknown) => data.activities.find((one) => one.id === Number(id));
export const ruleOf = (data: Pick<Built, "rules">, id: unknown) => (id === null || id === undefined || id === "" ? undefined : data.rules.find((one) => one.id === Number(id)));

function whole(errors: Errors, path: string, given: unknown, min: number, max: number, label: string): void {
  const value = numberOf(given);
  if (!Number.isInteger(value) || value < min || value > max) errors[path] = `${label} must be a whole number from ${min} to ${max}.`;
}
function percent(errors: Errors, path: string, given: unknown, min: number, label: string): void {
  const value = numberOf(given);
  if (!(value >= min && value <= 100)) errors[path] = `${label} must be ${min} to 100 %.`;
}
function words(errors: Errors, path: string, given: unknown, max: number, label: string, needed = true): void {
  if (!text(given) && needed) errors[path] = `${label} is missing.`;
  else if (text(given).length > max) errors[path] = `${label} is ${max} characters at most.`;
}
/** An item of a list: one there is, and only once. */
function item(errors: Errors, path: string, given: unknown, before: unknown[], items: string[]): void {
  if (!text(given)) errors[path] = "Pick an item.";
  else if (!items.some((name) => same(name, given))) errors[path] = `There is no item called ${text(given)}.`;
  else if (before.some((other) => same(other, given))) errors[path] = `${text(given)} is in the list twice.`;
}

// ---------------------------------------------------------------- activities

/** The times of a line. */
const LINE_TIMES = ["bite_from", "bite_to", "react", "reel_from", "reel_to"] as const;
const msOf = (seconds: unknown) => Math.round(numberOf(seconds) * 1000);

/** Those of a timing bar. */
const TIMING_TIMES = ["cross", "round"] as const;
/** Some of the times of a step, changed from one unit to the other. */
const timesIn = <T extends string>(step: object, times: readonly T[], as: (time: number) => number) =>
  Object.fromEntries(times.map((time) => [time, as((step as Record<string, number>)[time]!)])) as Record<T, number>;

/** An activity as it is edited: its times in seconds, and no animation as an empty choice. */
export const activityDraft = (activity: ActivityView): any => {
  const draft: any = copyOf(activity);
  draft.steps = activity.steps.map((step) => {
    const animation = step.animation ?? "";
    if (step.kind !== "cast") return { ...step, ...timesIn(step, step.kind === "line" ? LINE_TIMES : TIMING_TIMES, (ms) => ms / 1000), animation };
    const { ms, ...rest } = step;
    return { ...rest, seconds: ms / 1000, animation };
  });
  for (const ending of [draft.success, draft.failure]) ending.wait /= 1000;
  draft.body.stays /= 1000;
  draft.spots.rests /= 1000;
  draft.moved = null;
  return draft;
};

function stepPacket(step: any): StepView {
  const animation = step.animation || null, face = !!step.face;
  if (step.kind === "line") {
    return { kind: "line", animation, face, ...timesIn(step, LINE_TIMES, msOf), walk: Number(step.walk) };
  }
  if (step.kind === "timing") {
    return { kind: "timing", text: text(step.text), animation, face, zone: Number(step.zone), ...timesIn(step, TIMING_TIMES, msOf), hits: Number(step.hits), misses: Number(step.misses) };
  }
  // the time of a recipe's bar is the recipe's: what is left in the field is not used
  const ms = msOf(step.seconds);
  return { kind: "cast", text: text(step.text), ms: step.recipe_time && !(ms > 0) ? 1000 : ms, ...(step.recipe_time && { recipe_time: true }), still: !!step.still, animation, face };
}

/** Whether a try can fail. A craft has only a timing bar to fail at, and without one the fields of a failure are not shown. */
export const canFail = (draft: any): boolean => draft.where !== "station" || draft.steps.some((step: any) => step.kind === "timing");

/** What saving an activity sends (PROFESSION_EDITOR_SAVE_ACTIVITY). One that asks for no tool uses none up; at stations the recipe asks. */
export function activityPacket(draft: any) {
  const tool = draft.where === "station" ? "none" : draft.tool;
  const ending = (one: any) => ({ message: text(one?.message), tool_chance: tool === "none" ? 0 : Number(one?.tool_chance), wait: msOf(one?.wait) });
  return {
    id: draft.id, name: text(draft.name), where: draft.where, verb: text(draft.verb), reach: Number(draft.reach), tool, level: Number(draft.level), peace: !!draft.peace,
    uses: draft.uses.map((used: any) => ({ item: text(used.item), quantity: Number(used.quantity) })),
    steps: draft.steps.map(stepPacket),
    success: ending(draft.success), failure: canFail(draft) ? ending(draft.failure) : { message: "", tool_chance: 0, wait: 0 }, texts: copyOf(draft.texts),
    body: { ...draft.body, stays: msOf(draft.body.stays) }, spots: { rests: msOf(draft.spots.rests), around: Number(draft.spots.around) }, usual: draft.where === "anywhere" && draft.usual ? Number(draft.usual) : null,
  };
}

function lineErrors(errors: Errors, path: string, step: any, draft: any, at: number, limits: ActivityLimits): void {
  if (draft.where !== "tiles") errors[`${path}.kind`] = "A line needs tiles to be cast on.";
  else if (draft.steps.slice(0, at).some((other: any) => other.kind === "line")) errors[`${path}.kind`] = "An activity has one line at most.";
  if (errors[`${path}.kind`]) return;
  for (const time of LINE_TIMES) {
    const ms = msOf(step[time]), least = time === "bite_from" || time === "reel_from" ? 0 : 1;
    if (!(ms >= least && ms <= limits.ms)) errors[`${path}.${time}`] = `The time must be ${least / 1000} to ${limits.ms / 1000} seconds.`;
  }
  for (const what of ["bite", "reel"]) {
    const from = `${path}.${what}_from`, to = `${path}.${what}_to`;
    if (!errors[from] && !errors[to] && msOf(step[`${what}_to`]) < msOf(step[`${what}_from`])) errors[to] = "The longest can't be less than the shortest.";
  }
  whole(errors, `${path}.walk`, step.walk, 0, limits.walk, "The distance");
}

/** A time in seconds, of at least `least` ms and at most `max`. */
function seconds(errors: Errors, path: string, given: unknown, least: number, max: number, said: (most: number) => string): void {
  const ms = msOf(given);
  if (!(ms >= least && ms <= max)) errors[path] = said(max / 1000);
}

function timingErrors(errors: Errors, path: string, step: any, limits: ActivityLimits): void {
  words(errors, `${path}.text`, step.text, limits.text, "The bar's text");
  whole(errors, `${path}.zone`, step.zone, 1, 100, "The zone");
  whole(errors, `${path}.hits`, step.hits, 1, limits.hits, "Hits");
  whole(errors, `${path}.misses`, step.misses, 0, limits.misses, "Misses");
  for (const time of TIMING_TIMES) seconds(errors, `${path}.${time}`, step[time], 1, limits.ms, (most) => `The time must be above 0 and at most ${most} seconds.`);
}

export function activityErrors(draft: any, data: Built): Errors {
  const errors: Errors = {}, limits = data.limits.activity;
  words(errors, "name", draft.name, limits.name, "The name");
  if (!errors.name && data.activities.some((other) => other.id !== draft.id && same(other.name, draft.name))) errors.name = "That name is taken.";
  words(errors, "verb", draft.verb, limits.verb, "The verb");
  whole(errors, "reach", draft.reach, 1, limits.reach, "Reach");
  whole(errors, "level", draft.level, 0, limits.level, "The level");
  draft.uses.forEach((used: any, at: number) => {
    item(errors, `uses.${at}.item`, used.item, draft.uses.slice(0, at).map((one: any) => one.item), data.items);
    whole(errors, `uses.${at}.quantity`, used.quantity, 1, limits.quantity, "The amount");
  });
  if (draft.steps.length < 1 || draft.steps.length > limits.steps) errors.steps = `Add 1 to ${limits.steps} steps.`;
  // One it has stays allowed though the character has it no longer.
  const kept = activityOf(data, draft.id)?.steps.map((step) => step.animation) ?? [];
  draft.steps.forEach((step: any, at: number) => {
    const path = `steps.${at}`;
    if (step.kind === "line") lineErrors(errors, path, step, draft, at, limits);
    else if (step.kind === "timing") timingErrors(errors, path, step, limits);
    else {
      words(errors, `${path}.text`, step.text, limits.text, "The cast bar's text");
      const ms = msOf(step.seconds);
      if (step.recipe_time && draft.where !== "station") errors[`${path}.recipe_time`] = "Only at a station is there a recipe to take the time of.";
      else if (!step.recipe_time && !(ms >= 1 && ms <= limits.ms)) errors[`${path}.ms`] = `The time must be above 0 and at most ${limits.ms / 1000} seconds.`;
    }
    if (step.animation && !data.animations.some((one) => one.value === step.animation) && !kept.includes(step.animation)) errors[`${path}.animation`] = "The character has no such animation.";
  });
  for (const key of canFail(draft) ? ["success", "failure"] : ["success"]) {
    words(errors, `${key}.message`, draft[key].message, limits.text, "The message", false);
    if (draft.tool !== "none" && draft.where !== "station") percent(errors, `${key}.tool_chance`, draft[key].tool_chance, 0, "The chance");
    seconds(errors, `${key}.wait`, draft[key].wait, 0, limits.wait, (most) => `The wait must be 0 to ${most} seconds.`);
  }
  if (draft.where === "creatures") seconds(errors, "body.stays", draft.body.stays, 0, limits.stays, (most) => `It can stay for 0 to ${most} seconds.`);
  if (draft.where === "tiles") {
    seconds(errors, "spots.rests", draft.spots.rests, 0, limits.rests, (most) => `It can stay bare for 0 to ${most} seconds.`);
    whole(errors, "spots.around", draft.spots.around, 0, limits.around, "The distance");
  }
  if (draft.where === "anywhere" && draft.usual && ruleOf(data, draft.usual)?.activity_id !== draft.id) errors.usual = "Pick one of its own rule sets.";
  for (const key of Object.keys(draft.texts)) words(errors, `texts.${key}`, draft.texts[key], limits.text, "The text", false);
  return errors;
}

const secondsOf = (seconds: unknown) => {
  const s = Math.round(Number(seconds) * 100) / 100;
  return `${Number.isFinite(s) ? s : "?"} second${s === 1 ? "" : "s"}`;
};
const either = (names: string[], last: string) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${last} ${names.at(-1)}`);
const oneOf = (name: string) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
const amount = (one: { item: string; quantity: unknown }) => `${Number(one.quantity) > 1 ? `${one.quantity} ` : ""}${one.item || "an item"}`;

/** What a player goes through in one try of an activity as it is edited. `tools`: those a rule set takes; null when only the activity is spoken of. */
export function waySentence(draft: any, tools: string[] | null, animations: Built["animations"]): string {
  const steps: any[] = draft.steps, bars = steps.filter((step) => (step.kind ?? "cast") === "cast"), named = (tools ?? []).filter(Boolean);
  const needs = draft.tool === "none" || draft.where === "station" ? "" : `needs ${named.length ? either(named.map(oneOf), "or") : "a tool"} ${draft.tool === "hand" ? "in hand" : "in the bags"} and `;
  const own = bars.filter((step) => !step.recipe_time), total = own.reduce((sum, step) => sum + (Number(step.seconds) || 0), 0);
  const time = [own.length ? secondsOf(total) : "", own.length < bars.length ? "the time of the recipe" : ""].filter(Boolean).join(" and ");
  const still = bars.every((step) => step.still), walks = bars.every((step) => !step.still);
  const works = bars.length ? `${still ? "stands still" : walks ? "works" : "works, standing still for some of it,"} for ${time}${bars.length > 1 ? ` in ${bars.length} steps` : ""}` : "";
  // each kind of step once, in the order they begin
  const does = [...new Set(steps.map((step) => ({ line: "casts a line", timing: "hits a timing bar" })[step.kind as string] ?? works))];
  const played = [...new Set(steps.filter((step) => step.animation).map((step) => animations.find((one) => one.value === step.animation)?.label ?? step.animation))];
  return `The player ${needs}${does.filter(Boolean).join(", then ")}${played.length ? `, playing ${either(played, "then")}` : ", with no animation"}${bars.length === steps.length && walks ? ", and may walk" : ""}.`;
}

/** Where one done anywhere is done, and by which rule set. */
function anywhereWords(draft: any, data: Built): string[] {
  const usual = ruleOf(data, draft.usual), zoned = data.rules.some((rule) => rule.activity_id === draft.id && rule.zones.length > 0);
  if (usual) return [`From the professions window, wherever the player is. It goes by ${usual.name} where no zone has a rule set for it.`];
  return zoned ? ["From the professions window, only in zones with a rule set for it."] : ["From the professions window.", "Nobody can do it yet: it has no usual rule set, and no zone has one for it."];
}

const spanOf = (from: unknown, to: unknown) => (Number(from) === Number(to) ? `${to}` : `${from || 0} to ${to || "?"}`);

export function activitySummary(draft: any, data: Built): string[] {
  const lines = [waySentence(draft, null, data.animations)], station = draft.where === "station";
  for (const step of draft.steps.filter((one: any) => one.kind === "line")) {
    lines.push(
      `Waits ${spanOf(step.bite_from, step.bite_to)} s for a bite, then ${step.react || "?"} s to react. Reeling in takes ${step.reel_from || 0} s or more, and it gets away after ${step.reel_to || "?"} s.`,
      `Walking more than ${step.walk || 0} px away takes the line in.`,
    );
  }
  for (const step of draft.steps.filter((one: any) => one.kind === "timing")) {
    const hits = Number(step.hits), misses = Number(step.misses);
    lines.push(`Hit the zone ${hits === 1 ? "once" : `${step.hits || "?"} times`}, ${misses ? `${misses} miss${misses === 1 ? "" : "es"}` : "no miss"} allowed. Each press has ${secondsOf(step.round)}.`);
  }
  if (draft.where === "creatures") {
    const { looted, who, stays, goes } = draft.body;
    lines.push(`On dead creatures${looted ? ", once their loot is taken" : ""}. ${who === "group" ? "Only those who killed it" : "Anyone"} can do it, and the body ${goes ? "is gone then" : "stays"}.`);
    if (Number(stays) > 0) lines.push(`A body stays ${secondsOf(stays)} for it at least.`);
  }
  if (draft.where === "tiles") {
    const { rests, around } = draft.spots;
    if (Number(rests) > 0) lines.push(`A spot that gave something is bare for that player for ${secondsOf(rests)}${Number(around) > 0 ? `, with all of them within ${around} px` : ""}.`);
    // water is not used up, and needs no word of it
    else if (!draft.steps.some((step: any) => step.kind === "line")) lines.push("A spot is never used up: the same tile gives again and again.");
  }
  if (draft.where === "anywhere") lines.push(...anywhereWords(draft, data));
  else lines.push(station ? "The recipe says what it takes, gives and asks for." : `They may be up to ${draft.reach || "?"} px away.`);
  if (Number(draft.level) > 0) lines.push(`They must be level ${draft.level}.`);
  lines.push(draft.peace ? "It cannot be done in combat." : "It can be done in combat.");
  const used = draft.uses.filter((one: any) => one.item);
  if (used.length) lines.push(station ? `Every craft uses up ${either(used.map(amount), "and")} beside its materials.` : `Every try uses up ${either(used.map(amount), "and")}, whatever comes of it.`);
  const { success, failure } = draft;
  if (!station && draft.tool !== "none" && (Number(success.tool_chance) > 0 || Number(failure.tool_chance) > 0)) {
    lines.push(`The tool breaks in ${Number(success.tool_chance) || 0} % of the tries that succeed and ${Number(failure.tool_chance) || 0} % of those that fail.`);
  }
  const won = Number(success.wait) || 0, lost = (canFail(draft) && Number(failure.wait)) || 0;
  if (won && won === lost) lines.push(`Then wait ${secondsOf(won)} before the next try.`);
  else if (won || lost) lines.push(`Then wait ${[won ? `${secondsOf(won)} after a success` : "", lost ? `${secondsOf(lost)} after a failure` : ""].filter(Boolean).join(", or ")}.`);
  const bare = draft.tool === "none" || draft.where === "tiles" || station ? [] : data.rules.filter((rule) => rule.activity_id === draft.id && rule.tools.length === 0).map((rule) => rule.name);
  if (bare.length) lines.push(`Nobody can do it by ${either(bare, "and")} until a tool is picked there.`);
  if (draft.where === "creatures") lines.push(...sharedCreatures(data, data.rules.filter((rule) => rule.activity_id === draft.id)));
  if (draft.where === "world" && !won && data.areas.some((area) => area.stays && ruleOf(data, area.rule_id)?.activity_id === draft.id)) lines.push("Something it is done on stays once used, and it has no wait: it can be used without end.");
  if (draft.used_by.length > 1) lines.push(`${either(draft.used_by, "and")} share it: a change is for all of them.`);
  return lines;
}

// ------------------------------------------------------------- where it is done

/** The texts an activity done there, with these steps, can say: those the server has for it. */
export function textsOf(where: Where, steps: any[]): string[] {
  if (where === "station") return ["gone", "unknown", "place", "far", "dead", "combat", "trading", "full", "failed", "profession", "skill", "tool", "uses", "level", "waiting"];
  const anywhere = ["dead", "stunned", "moving", "combat", "full", "failed", "profession", "skill", "tool", "uses", "level", "nothing", "broke", "waiting"];
  if (where === "anywhere") return [...anywhere, "unready"];
  const all = ["gone", "far", ...anywhere];
  if (where === "world") return [...all, "lost"];
  if (where === "creatures") return [...all, "lost", "unready", "unlooted", "notyours"];
  return [...all, "unready", "bare", ...(steps.some((step) => step.kind === "line") ? ["missed", "strayed", "stowed"] : [])];
}

const counted = (n: number, word: string) => (n ? [`${n} ${word}${n === 1 ? "" : "s"}`] : []);

/** Why where it is done can't change now, or null. */
export function whereHeld(draft: any, data: Built & { recipes: Array<{ activity_id: number | null }> }): string | null {
  const rules = data.rules.filter((rule) => rule.activity_id === draft.id);
  const under = [...counted(rules.length, "rule set"), ...counted(rules.reduce((sum, rule) => sum + rule.tiles, 0), "tile"), ...counted(data.recipes.filter((recipe) => recipe.activity_id === draft.id).length, "recipe")];
  return under.length ? `Locked while something is under it: ${under.join(", ")}.` : null;
}

/** What a new step is filled in with. */
export const plainStep = () => ({ kind: "cast", text: "Working", seconds: 1, animation: "cast_*", still: true, face: true });
export const timingStep = () => ({ kind: "timing", text: "Steady", animation: "cast_*", face: true, zone: 20, cross: 1.2, hits: 3, misses: 1, round: 10 });
export const lineStep = () => ({ kind: "line", animation: "cast_*", face: true, bite_from: 3, bite_to: 10, react: 5, reel_from: 1, reel_to: 60, walk: 64 });

/** An activity's draft moved somewhere else: it keeps the steps that can be done there. `moved`: what it lost, in words. */
export function withWhere(draft: any, where: Where): any {
  const line = where !== "tiles" && draft.steps.some((step: any) => step.kind === "line"), timed = where !== "station" && draft.steps.some((step: any) => step.recipe_time);
  const steps = draft.steps.filter((step: any) => (step.kind === "line" ? !line : !(step.recipe_time && timed)));
  const said = [line ? "The line was taken out: it needs tiles to be cast on." : "", timed ? "The bar of the recipe's time was taken out: only a station has recipes." : ""].filter(Boolean);
  // at stations the reach is a setting of the game, and anywhere there is none: the field is not shown
  const reach = (where === "station" || where === "anywhere") && !(Number.isInteger(numberOf(draft.reach)) && Number(draft.reach) > 0) ? 100 : draft.reach;
  return { ...draft, where, reach, steps: steps.length ? steps : [plainStep()], moved: said.join(" ") || null };
}

/** The activities a recipe can be made by: those at stations, of its profession when it has one. */
export function recipeActivities(data: Pick<Built, "professions" | "activities">, professionId: unknown): ActivityView[] {
  const profession = professionOf(data, professionId);
  return data.activities.filter((activity) => activity.where === "station" && (!profession || profession.activities.includes(activity.id)));
}

/** The one a recipe is made by: what it names, if its profession has that; else the original, else the first there is. */
export function recipeActivity(data: Pick<Built, "professions" | "activities">, professionId: unknown, wanted: unknown): number | null {
  const open = recipeActivities(data, professionId);
  return (open.find((activity) => activity.id === Number(wanted)) ?? open.find((activity) => activity.builtin === "crafting") ?? open[0])?.id ?? null;
}

// ----------------------------------------------------------------- rule sets

const colorsOf = (data: Built, rule: { colors?: Gains | null; profession_id?: unknown }) => copyOf(rule.colors ?? professionOf(data, rule.profession_id)?.gains ?? data.defaults.gains);

export const ruleDraft = (rule: RuleView, data: Built): any => ({ ...copyOf(rule), own_colors: !!rule.colors, colors: colorsOf(data, rule) });

/** A new rule set, for the activity and the profession it was asked for from. */
export function blankRule(data: Built, preset: { activity_id?: number; profession_id?: number | null } = {}): any {
  const profession_id = preset.profession_id ?? null;
  return {
    id: null, name: "New Rule Set", activity_id: preset.activity_id ?? ruleActivities(data, profession_id)[0]?.id ?? null, profession_id, required_skill: 0, tools: [],
    gives: [{ item: "", chance: 100, min: 1, max: 1, skill: 0 }], pick: "one", fail_chance: 0, fail_until: 0, own_colors: false, colors: colorsOf(data, { profession_id }), xp: 0, xp_gray: true, areas: 0, tiles: 0, zones: [], usual: [],
    creatures: { types: [], named: [] }, skill_per_level: 0,
  };
}

/** The activities a rule set can be of: all but those at stations, of its profession when it has one. */
export function ruleActivities(data: Built, professionId: unknown): ActivityView[] {
  const profession = professionOf(data, professionId);
  return data.activities.filter((activity) => activity.where !== "station" && (!profession || profession.activities.includes(activity.id)));
}

/** A rule set's draft moved to another profession, or to none: it takes that one's skill gain, and one of its activities. */
export function withRuleProfession(draft: any, data: Built): any {
  const next = { ...draft }, open = ruleActivities(data, draft.profession_id);
  if (!next.own_colors) next.colors = colorsOf(data, { profession_id: draft.profession_id });
  if (!open.some((activity) => activity.id === Number(next.activity_id))) next.activity_id = open[0]?.id ?? null;
  return next;
}

/** What saving a rule set sends (PROFESSION_EDITOR_SAVE_RULE). With no profession there is no skill to need or to gain. */
export function rulePacket(draft: any) {
  const asks = !!draft.profession_id;
  return {
    id: draft.id, name: text(draft.name), activity_id: Number(draft.activity_id), profession_id: asks ? Number(draft.profession_id) : null, required_skill: asks ? Number(draft.required_skill) : 0,
    tools: draft.tools.map(text).filter(Boolean),
    gives: draft.gives.map((give: any) => ({ item: text(give.item), chance: Number(give.chance), min: Number(give.min), max: Number(give.max), skill: asks ? Number(give.skill) : 0 })),
    pick: draft.pick, fail_chance: Number(draft.fail_chance), fail_until: Number(draft.fail_until), colors: asks && draft.own_colors ? gainsOf(draft.colors) : null, xp: Number(draft.xp), xp_gray: !!draft.xp_gray,
    creatures: { types: draft.creatures.types.map((one: any) => ({ type: lower(one.type), from: Number(one.from), to: Number(one.to) })), named: draft.creatures.named.filter(Boolean).map(Number) },
    skill_per_level: asks ? Number(draft.skill_per_level) : 0,
  };
}

export function ruleErrors(draft: any, data: Built): Errors {
  const errors: Errors = {}, limits = data.limits.rule, activity = activityOf(data, draft.activity_id), profession = professionOf(data, draft.profession_id);
  if (!text(draft.name)) errors.name = "A rule set needs a name.";
  else if (text(draft.name).length > limits.name) errors.name = `A rule set's name is ${limits.name} characters at most.`;
  else if (data.rules.some((other) => other.id !== draft.id && other.activity_id === Number(draft.activity_id) && same(other.name, draft.name))) errors.name = "That name is taken.";
  if (!activity) errors.activity_id = "Pick an activity.";
  else if (activity.where === "station") errors.activity_id = `${activity.name} goes by recipes, not rule sets.`;
  else if (profession && !profession.activities.includes(activity.id)) errors.activity_id = "Pick one of the profession's activities.";
  if (draft.profession_id && !profession) errors.profession_id = "That profession does not exist.";
  const skillAt = (path: string, skill: unknown) => {
    const bad = profession && badSkill(skill, profession);
    if (bad) errors[path] = bad;
  };
  skillAt("required_skill", draft.required_skill);
  if (profession && draft.own_colors) checkGains(draft.colors, "colors", errors);

  const tools: string[] = draft.tools.map(text);
  if (activity && activity.tool !== "none") tools.forEach((tool, at) => { if (tool) item(errors, `tools.${at}`, tool, tools.slice(0, at), data.items); });
  draft.gives.forEach((give: any, at: number) => {
    const path = `gives.${at}`;
    item(errors, `${path}.item`, give.item, draft.gives.slice(0, at).map((one: any) => one.item), data.items);
    percent(errors, `${path}.chance`, give.chance, limits.chanceMin, "The chance");
    whole(errors, `${path}.min`, give.min, 1, limits.quantity, "The least");
    whole(errors, `${path}.max`, give.max, 1, limits.quantity, "The most");
    if (!errors[`${path}.min`] && !errors[`${path}.max`] && Number(give.min) > Number(give.max)) errors[`${path}.max`] = "The most can't be less than the least.";
    skillAt(`${path}.skill`, give.skill);
  });
  if (profession && draft.gives.length && !Object.keys(errors).some((path) => path.startsWith("gives")) && !errors.required_skill && !draft.gives.some((give: any) => Number(give.skill) <= Number(draft.required_skill))) {
    errors.gives = "At least one item must be open at the skill needed.";
  }
  percent(errors, "fail_chance", draft.fail_chance, 0, "The chance to fail");
  if (!Number.isInteger(numberOf(draft.fail_until)) || Number(draft.fail_until) < 0) errors.fail_until = "The skill at which none fails is a whole number from 0.";
  whole(errors, "xp", draft.xp, 0, limits.xp, "Experience");
  if (activity?.where === "creatures") creatureErrors(errors, draft, data);
  return errors;
}

// --------------------------------------------------------- dead creatures

const creatureNamed = (data: Pick<Built, "creatures">, id: unknown) => data.creatures.find((one) => one.id === Number(id));
const creatureName = (data: Pick<Built, "creatures">, id: unknown) => creatureNamed(data, id)?.name ?? `Gone (${id})`;
/** More than one creature of a type: "beasts", "undead". */
const manyOf = (type: string) => (/(s|undead|kin)$/.test(type) ? type : `${type}s`);
export const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const levelsOf = (from: unknown, to: unknown) => (Number(from) === Number(to) ? `${to}` : `${from || "?"} to ${to || "?"}`);

/** The creatures a rule set is for: "Beasts 1 to 10, Old Grizzly". */
export const creatureWords = ({ creatures: { types, named } }: { creatures: { types: any[]; named: unknown[] } }, data: Pick<Built, "creatures">): string =>
  [...types.filter((one) => one.type).map((one) => `${capital(manyOf(lower(one.type)))} ${levelsOf(one.from, one.to)}`), ...named.filter(Boolean).map((id) => creatureName(data, id))].join(", ") || "no creature yet";

/** The types the creatures have, each with the lowest and highest level of its creatures; and `picked`, though none has it. */
export function creatureTypes(data: Pick<Built, "creatures">, picked = ""): Array<{ type: string; from: number; to: number }> {
  const types = new Map<string, { type: string; from: number; to: number }>();
  for (const { type: given, from, to } of data.creatures) {
    const type = lower(given), held = types.get(type);
    if (type) types.set(type, { type, from: Math.min(from, held?.from ?? from), to: Math.max(to, held?.to ?? to) });
  }
  const type = lower(picked);
  if (type && !types.has(type)) types.set(type, { type, from: 1, to: 1 });
  return [...types.values()].sort((a, b) => a.type.localeCompare(b.type));
}

/** The levels two entries of a type have in common, or null. */
function sharedLevels(a: { from: unknown; to: unknown }, b: { from: unknown; to: unknown }): { from: number; to: number } | null {
  const from = Math.max(Number(a.from), Number(b.from)), to = Math.min(Number(a.to), Number(b.to));
  return from <= to ? { from, to } : null;
}

function creatureErrors(errors: Errors, draft: any, data: Built): void {
  const { rule: limits, activity: { level } } = data.limits, { types, named } = draft.creatures;
  types.forEach((one: any, at: number) => {
    const path = `creatures.types.${at}`;
    for (const end of ["from", "to"]) whole(errors, `${path}.${end}`, one[end], 1, level, "The level");
    if (!errors[`${path}.from`] && !errors[`${path}.to`] && Number(one.to) < Number(one.from)) errors[`${path}.to`] = "The highest level can't be less than the lowest.";
    if (!text(one.type)) errors[`${path}.type`] = "Pick a type.";
    else if (types.slice(0, at).some((other: any) => same(other.type, one.type) && sharedLevels(other, one))) errors[`${path}.type`] = "Some of these levels are in the list already.";
  });
  // one it names already may have been deleted since
  const kept = ruleOf(data, draft.id)?.creatures.named ?? [];
  named.forEach((id: unknown, at: number) => {
    const path = `creatures.named.${at}`;
    if (!id) errors[path] = "Pick a creature.";
    else if (!creatureNamed(data, id) && !kept.includes(Number(id))) errors[path] = "That creature does not exist.";
    else if (named.slice(0, at).some((other: unknown) => Number(other) === Number(id))) errors[path] = "It is in the list twice.";
  });
  const more = numberOf(draft.skill_per_level);
  if (draft.profession_id && !(more >= 0 && more <= limits.perLevel)) errors.skill_per_level = `The skill for each level is 0 to ${limits.perLevel}.`;
}

/** The skill needed at the highest level of a rule set's creatures, as an example. Null when it is the same at every level. */
export function levelExample(draft: any, data: Built): string | null {
  const profession = professionOf(data, draft.profession_id), more = Number(draft.skill_per_level);
  if (!profession || !(more > 0)) return null;
  const all: Array<{ who: string; level: number }> = [
    ...draft.creatures.types.filter((one: any) => one.type).map((one: any) => ({ who: `A level ${one.to} ${lower(one.type)}`, level: Number(one.to) })),
    ...draft.creatures.named.flatMap((id: unknown) => creatureNamed(data, id) ?? []).map((one: CreatureChoice) => ({ who: `${one.name} at level ${one.to}`, level: one.to })),
  ].sort((a, b) => b.level - a.level);
  if (!all.length) return null;
  const { who, level } = all[0]!, skill = Number(draft.required_skill) + Math.floor(more * Math.max(0, level - 1));
  const short = badSkill(skill, profession);
  return `${who} needs ${skill} ${profession.name}${short ? `, and ${short.replace(/ skill\.$/, "")}: nobody can do it there.` : "."}`;
}

/** Where rule sets of one activity are for the same creature in the same way, by name or by type: only the older of two is used. */
function sharedCreatures(data: Pick<Built, "creatures">, rules: Array<Pick<RuleView, "name" | "creatures"> & { id: number | null }>): string[] {
  const oldest = [...rules].sort((a, b) => (a.id ?? Infinity) - (b.id ?? Infinity));
  return oldest.flatMap((rule, at) => oldest.slice(at + 1).flatMap((other) => {
    const names = rule.creatures.named.filter((id) => id && other.creatures.named.some((one) => Number(one) === Number(id))).map((id) => creatureName(data, id));
    const types = rule.creatures.types.flatMap((one) => other.creatures.types.filter((two) => one.type && same(one.type, two.type)).flatMap((two) => {
      const both = sharedLevels(one, two);
      return both ? [`${manyOf(lower(one.type))} of level${both.from === both.to ? "" : "s"} ${levelsOf(both.from, both.to)}`] : [];
    }));
    const shared = [...types, ...names];
    return shared.length ? [`${rule.name} and ${other.name} are both for ${either(shared, "and")}. The older one, ${rule.name}, is used.`] : [];
  }));
}

/** What is said of the creatures of a rule set as it is edited. */
function creatureLines(draft: any, data: Built): string[] {
  const { types, named } = draft.creatures, example = levelExample(draft, data);
  if (!types.some((one: any) => one.type) && !named.some(Boolean)) return ["It is for no creature yet, so it is never used. Pick some."];
  const others = data.rules.filter((rule) => rule.activity_id === Number(draft.activity_id) && rule.id !== draft.id);
  return [`It is for: ${creatureWords(draft, data)}.`, ...(example ? [example] : []), ...others.flatMap((other) => sharedCreatures(data, [other, draft]))];
}

const range = (give: any) => `${Number(give.min) === Number(give.max) ? (Number(give.max) > 1 ? `${give.max} ` : "") : `${give.min || "?"} to ${give.max || "?"} `}${give.item || "an item"}`;
const share = (value: number) => `${Math.round(value * 10) / 10} %`;

/** What a rule set asks of a player, in words. */
export const needsWords = (profession: string | undefined, skill: unknown, verb: string): string =>
  (profession ? `They need ${[Number(skill) || "", profession].filter(Boolean).join(" ")} to ${verb} it.` : `Anyone can ${verb} it.`);

export function ruleSummary(draft: any, data: Built): string[] {
  const activity = activityOf(data, draft.activity_id), profession = professionOf(data, draft.profession_id);
  const lines = activity ? [waySentence(activityDraft(activity), draft.tools, data.animations)] : [];
  if (activity && activity.tool !== "none" && !draft.tools.some(Boolean)) {
    lines.push(activity.where === "tiles" ? "Works only in zones, with the tools of the tile." : "It asks for a tool and none is picked, so nobody can do it yet.");
  }
  lines.push(needsWords(profession?.name, draft.required_skill, activity?.verb ?? "do"));
  if (activity?.where === "creatures") lines.push(...creatureLines(draft, data));
  const open: any[] = draft.gives.filter((give: any) => give.item && (!profession || Number(give.skill) <= Number(draft.required_skill)));
  if (open.length === 0) lines.push(draft.gives.length ? "Pick what it gives." : "It gives no item.");
  else if (draft.pick === "each") lines.push(`Each try gives ${open.map((give) => `${range(give)} (${share(Number(give.chance) || 0)})`).join(", and ")}, each by its own chance.`);
  else {
    const sum = open.reduce((total, give) => total + (Number(give.chance) || 0), 0);
    lines.push(open.length === 1 ? `Each try gives ${range(open[0])}.` : `Each try gives one of: ${open.map((give) => `${range(give)} (${share(((Number(give.chance) || 0) / (sum || 1)) * 100)})`).join(", ")}.`);
  }
  const later = draft.gives.length - open.length;
  if (profession && open.length && later > 0) lines.push(`${later} more open${later === 1 ? "s" : ""} with more skill.`);
  if (Number(draft.fail_chance) > 0) lines.push(`${share(Number(draft.fail_chance))} of tries fail${profession ? ` at that skill, and none from ${draft.fail_until || 0} on` : ""}.`);
  if (Number(draft.xp) > 0) lines.push(`Each success gives ${draft.xp} experience${profession && draft.xp_gray ? ", until it is gray to the player" : ""}.`);
  return lines;
}

// --------------------------------------------------------------------- areas

/** One with no radius is an object: one node, on an exact spot. */
export const isObject = (d: any): boolean => numberOf(d.radius) === 0;
const REGROW = { min: 60, max: 120 };

/** A new area on the map the admin is on, or an object, with everything but where it is, for the rule set it was asked for from. */
export function blankArea(data: Built, preset: { rule_id?: number; object?: boolean } = {}): any {
  const rule = ruleOf(data, preset.rule_id);
  return {
    id: null, map: data.here, x: null, y: null, radius: preset.object ? 0 : 128, size: data.defaults.areaSize, item: rule?.gives[0]?.item ?? "", rule_id: rule?.id ?? null,
    max_nodes: preset.object ? 1 : 5, respawn_min_s: REGROW.min, respawn_max_s: REGROW.max, enabled: true, stays: false,
  };
}

function regrowErrors(d: any, most: number): Errors {
  const errors: Errors = {};
  whole(errors, "respawn_min_s", d.respawn_min_s, 0, most, "Shortest regrow");
  whole(errors, "respawn_max_s", d.respawn_max_s, 0, most, "Longest regrow");
  if (!errors.respawn_min_s && !errors.respawn_max_s && Number(d.respawn_min_s) > Number(d.respawn_max_s)) errors.respawn_max_s = "Longest regrow can't be shorter than shortest regrow.";
  return errors;
}

/** What saving an area sends, and asking for its preview. */
export function areaPacket(d: any) {
  // what stays does not regrow: times left half typed behind the switch are not sent
  const kept = !d.stays || !Object.keys(regrowErrors(d, 86_400)).length;
  return {
    id: d.id, x: d.x, y: d.y, radius: d.radius, size: d.size, item: text(d.item), rule_id: Number(d.rule_id), max_nodes: d.max_nodes,
    respawn_min_s: kept ? d.respawn_min_s : REGROW.min, respawn_max_s: kept ? d.respawn_max_s : REGROW.max, enabled: d.enabled, stays: !!d.stays,
  };
}

export function areaErrors(d: any, data: Built): Errors {
  const errors: Errors = {}, l = data.limits.area;
  whole(errors, "x", d.x, 0, l.coordinateMax, "X");
  whole(errors, "y", d.y, 0, l.coordinateMax, "Y");
  // A new one goes on the map the admin is on when it is saved.
  if (d.id === null && !same(d.map, data.here)) errors.x = `This is a spot on ${d.map}, and you are on ${data.here} now. Use your position, or go back.`;
  if (!isObject(d)) whole(errors, "radius", d.radius, l.radiusMin, l.radiusMax, "Radius");
  whole(errors, "size", d.size, l.sizeMin, l.sizeMax, "Size");
  if (!isObject(d)) whole(errors, "max_nodes", d.max_nodes, 1, l.nodesMax, "Nodes at once");
  if (!d.stays) Object.assign(errors, regrowErrors(d, l.respawnMax));
  item(errors, "item", d.item, [], data.items);
  if (activityOf(data, ruleOf(data, d.rule_id)?.activity_id)?.where !== "world") errors.rule_id = "Pick a rule set.";
  return errors;
}

const regrow = (s: unknown) => (numberOf(s) >= 60 && Number(s) % 60 === 0 ? `${Number(s) / 60} min` : `${Number.isFinite(numberOf(s)) ? s : "?"} s`);

/** An area in a list, beside the item it shows. */
export const areaNote = (area: AreaView, data: Pick<Built, "rules">): string =>
  [
    area.map, ruleOf(data, area.rule_id)?.name ?? "No rule set", isObject(area) ? "object" : `${area.max_nodes} at once`,
    area.stays ? "stays" : `${isObject(area) ? "back in" : "regrow"} ${regrow(area.respawn_min_s)} to ${regrow(area.respawn_max_s)}`,
  ].join(" · ");

/** What an area does in the game, a line each. */
export function areaSummary(d: any, data: Built): string[] {
  const rule = ruleOf(data, d.rule_id), activity = activityOf(data, rule?.activity_id), at = `(${d.x ?? "?"}, ${d.y ?? "?"})`, look = d.item || "the item you pick";
  const back = `${regrow(d.respawn_min_s)} to ${regrow(d.respawn_max_s)}`;
  return [
    ...(isObject(d)
      ? [`It stands at ${at}, on each layer of ${d.map}. It looks like ${look}.`, d.stays ? "It stays once it was used, for everyone." : `Once used, it is back in ${back}.`]
      : [
        `Up to ${d.max_nodes ?? "?"} of them stand at once inside ${d.radius ?? "?"} px of ${at}, on each layer of ${d.map}. They look like ${look}.`,
        d.stays ? "One stays once it was used, for everyone." : `One that was used grows back in ${back}, somewhere else in the circle.`,
      ]),
    ...(d.stays && activity && !activity.success.wait ? [`Nothing makes a player wait between tries, so it can be used without end. Set a wait on ${activity.name}.`] : []),
    ...(rule ? ruleSummary(ruleDraft(rule, data), data) : ["Pick a rule set: it says what they give and ask for."]),
    ...(d.enabled ? [] : ["It is off: nothing spawns until it is turned on and saved."]),
  ];
}

/** The rule sets an area can go by, each with the profession and the activity it is of. */
export const ruleChoices = (data: Built) =>
  data.rules.filter((rule) => activityOf(data, rule.activity_id)?.where === "world").map((rule) => ({
    value: rule.id, label: [rule.name, professionOf(data, rule.profession_id)?.name ?? "No profession", activityOf(data, rule.activity_id)!.name].join(" · "),
  }));

/** What the dialog before deleting a rule set says. One that is an activity's usual one is refused, and it says so. */
export function ruleWarning(draft: { usual?: readonly string[] }): string[] {
  const usual = draft.usual ?? [];
  if (!usual.length) return ["This cannot be undone.", "One that an area, an object, a tile or a zone still goes by is not deleted."];
  const names = usual.length === 1 ? usual[0] : `${usual.slice(0, -1).join(", ")} and ${usual.at(-1)}`;
  return ["This cannot be undone.", `It is the usual rule set of ${names}, so it is not deleted: pick another usual one there first.`];
}

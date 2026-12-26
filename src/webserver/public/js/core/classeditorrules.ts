import { cleanEntries, entryErrors, isColor, missingParticle, numberError, particleNames, type EffectTypeRule, type Entry } from "./effectrules.js";
import type { TalentGate, TalentPlace } from "./talentrules.js";

// The rules of the class editor (classeditorbridge.ts draws it): what a subclass starts as, what each save sends, and the
// server's checks run first here. No DOM, so the tests load it alone.

export interface ClassSpell { spell: string; level: number }
export interface Resource { name: string; max: number | null; color: string; decaySeconds: number | null }

/** What the buff of a look is called, and how it changes the character. A server from before it sends none. */
export interface LookStyle { name: string; color: string; strength: number; transparency: number; edge: string; edge_strength: number; flames: string; flames_light: string; flames_light2: string; flames_strength: number; eyes: string; eyes_strength: number }
export const styleDraft = (style: Partial<LookStyle> | undefined): LookStyle => ({ name: "", color: "", strength: 0, transparency: 0, edge: "", edge_strength: 0, flames: "", flames_light: "", flames_light2: "", flames_strength: 0, eyes: "", eyes_strength: 0, ...style });
/** The most a look can be seen through (the server's TRANSPARENCY_MAX). */
export const TRANSPARENCY_MAX = 90;

/** What is wrong with it. The server checks it again. */
export function styleErrors(style: LookStyle | undefined, nameMax: number): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!style) return errors;
  if (String(style.name ?? "").trim().length > nameMax) errors["look_style.name"] = `Buff name must be ${nameMax} characters or fewer.`;
  for (const key of ["color", "edge", "flames", "flames_light", "flames_light2", "eyes"] as const) if (style[key] && !isColor(style[key])) errors[`look_style.${key}`] = "Pick a color. One looks like #3b82f6.";
  for (const [key, label, max] of [["strength", "Strength of the color", 100], ["transparency", "Transparency", TRANSPARENCY_MAX], ["edge_strength", "Strength of the edge", 100],
    ["flames_strength", "Strength of the flames", 100], ["eyes_strength", "Strength of the eyes", 100]] as const) {
    const wrong = numberError(style[key] ?? 0, { label, max });
    if (wrong) errors[`look_style.${key}`] = wrong;
  }
  return errors;
}

export interface Subclass {
  /** Null until it is saved. */
  id: number | null;
  class_id: number;
  name: string;
  role: string;
  description: string;
  passive_name: string;
  passive_text: string;
  passives: Entry[];
  resource: Resource | null;
  spells: ClassSpell[];
  /** Particle names, comma separated. */
  look: string;
  look_style?: LookStyle;
  /** A server from before talents sends none. */
  talents?: TalentTree;
}

/** One talent of a place in the tree: what it does for each rank, and the spells it teaches. */
export interface TalentOption { name: string; text: string; icon: string | null; rules: Entry[]; spells: ClassSpell[] }
export interface Talent extends TalentPlace { options: TalentOption[] }
export interface TalentTree { gates: TalentGate[]; nodes: Talent[] }
export interface TalentLimits { rows: number; columns: number; ranks: number; options: number; gates: number; rules: number; spells: number; name: number; text: number }

/** What the server says about subclasses. A server from before them sends none of it. */
export interface SubclassData {
  subclasses?: Subclass[];
  roles?: string[];
  particles?: string[];
  passiveTypes?: EffectTypeRule[];
  passivesMax?: number;
  subclassesMax?: number;
  roleMax?: number;
  resourceMax?: number;
  passiveTextMax?: number;
  talentTypes?: EffectTypeRule[];
  talentLimits?: TalentLimits;
  icons?: Array<{ name: string; icon: string | null }>;
}
export interface ClassLimits { nameMax: number; descriptionMax: number; spellsMax: number; levelMax: number }
export type TalentData = SubclassData & { levelMax: number };
type Data = SubclassData & ClassLimits & { spells: Array<{ name: string }> };

export const RULE_WORDS = { one: "rule", owner: "subclass" };
export const TALENT_WORDS = { one: "rule", owner: "talent" };

const lower = (s: unknown): string => String(s ?? "").toLowerCase();
const text = (s: unknown): string => String(s ?? "");
const list = <T>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);

/** Whether the server knows subclasses, and whether it knows looks. */
export const knowsSubclasses = (data: SubclassData): boolean => Array.isArray(data.subclasses);
export const knowsTalents = (data: SubclassData): boolean => Array.isArray(data.talentTypes) && !!data.talentLimits;
export const knowsLooks = (data: SubclassData): boolean => Array.isArray(data.particles);

export const subclassesOf = (data: SubclassData, classId: number | null): Subclass[] =>
  classId === null ? [] : list(data.subclasses).filter((s) => s.class_id === classId);

/** A subclass to edit, from what the server holds. */
export function subclassDraft(held: Subclass): Subclass {
  const s = JSON.parse(JSON.stringify(held)) as Subclass;
  return { ...s, passives: list(s.passives), spells: list(s.spells), resource: s.resource ?? null, look: text(s.look), ...(s.look_style ? { look_style: styleDraft(s.look_style) } : {}) };
}

export const blankSubclass = (classId: number): Subclass => ({
  id: null, class_id: classId, name: "New subclass", role: "", description: "", passive_name: "", passive_text: "", passives: [], resource: null, spells: [], look: "", look_style: styleDraft(undefined),
  talents: { gates: [], nodes: [] },
});

export const blankResource = (data: SubclassData): Resource => ({ name: "", max: Math.min(100, data.resourceMax ?? 100), color: "#3b82f6", decaySeconds: 0 });

/** What saving a subclass sends. */
export function subclassPacket(s: Subclass, types: EffectTypeRule[], talentTypes?: EffectTypeRule[]): object {
  const { resource } = s;
  return {
    id: s.id, class_id: s.class_id, name: text(s.name).trim(), role: text(s.role).trim(), description: text(s.description),
    passive_name: text(s.passive_name).trim(), passive_text: text(s.passive_text), passives: cleanEntries(types, s.passives),
    resource: resource && { name: text(resource.name).trim(), max: Number(resource.max), color: resource.color, decaySeconds: Number(resource.decaySeconds) || 0 },
    spells: s.spells.map((e) => ({ spell: e.spell, level: e.level })), look: text(s.look),
    ...(s.look_style ? { look_style: s.look_style } : {}),
    ...(s.talents && talentTypes ? { talents: treePacket(s.talents, talentTypes) } : {}),
  };
}

// ---------------------------------------------------------------- talents

const treePacket = (tree: TalentTree, types: EffectTypeRule[]): object => ({
  gates: tree.gates.map((g) => ({ row: Number(g.row), points: Number(g.points) })),
  nodes: tree.nodes.map((n) => ({
    id: n.id, row: n.row, column: n.column, ranks: Number(n.ranks), needs: n.needs,
    options: n.options.map((o) => ({ name: text(o.name).trim(), text: text(o.text).trim(), icon: text(o.icon) || null, rules: cleanEntries(types, o.rules), spells: o.spells.map((e) => ({ spell: e.spell, level: Number(e.level) })) })),
  })),
});

export const blankOption = (name: string): TalentOption => ({ name, text: "", icon: null, rules: [], spells: [] });

/** A new talent in a place, with an id no other of the tree has. */
export function blankTalent(tree: TalentTree, row: number, column: number): Talent {
  let id = tree.nodes.length + 1;
  while (tree.nodes.some((n) => n.id === `t${id}`)) id++;
  return { id: `t${id}`, row, column, ranks: 1, needs: [], options: [blankOption("New talent")] };
}

/** Joins two talents with a line from the upper to the lower. False for two in one row, or joined already. */
export function joinTalents(a: Talent, b: Talent): boolean {
  if (a.row === b.row) return false;
  const [upper, lower] = a.row < b.row ? [a, b] : [b, a];
  if (lower.needs.includes(upper.id)) return false;
  lower.needs = [...lower.needs, upper.id];
  return true;
}

export function unjoinTalents(tree: TalentTree, from: string, to: string): void {
  for (const n of tree.nodes) if (n.id === to) n.needs = n.needs.filter((id) => id !== from);
}

export function putTalent(tree: TalentTree, made: Talent): void {
  tree.nodes.push(made);
}

/** The tree as text that is the same for the same tree, whatever order its parts are in. */
export const canonicalTree = (tree: TalentTree): string => JSON.stringify({
  gates: [...tree.gates].sort((a, b) => Number(a.row) - Number(b.row)),
  nodes: [...tree.nodes].sort((a, b) => a.id.localeCompare(b.id)).map((n) => ({ ...n, needs: [...n.needs].sort() })),
});

/** The free row for a gate nearest to the one wished for, or null. */
export function gateRowNear(tree: TalentTree, wished: number, rows: number): number | null {
  let best: number | null = null;
  for (let row = 2; row <= rows; row++) {
    if (tree.gates.some((g) => Number(g.row) === row)) continue;
    if (best === null || Math.abs(row - wished) < Math.abs(best - wished)) best = row;
  }
  return best;
}

/** "frost_bolt" as players read it: "Frost Bolt". */
export const labelOf = (name: unknown): string => text(name).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
/** A stat's label as a name: "Critical chance (points)" is "Critical chance", "Most health" is "Health". */
export const shapeEntry = (label: string): string => {
  const name = label.replace(/ \(.*\)$/, "").replace(/^Most /, "");
  return name.charAt(0).toUpperCase() + name.slice(1);
};

const ABOUT_SPELL: Record<string, string> = {
  spell_power: "Increases the damage and healing of {s} by {v}%.", spell_cooldown: "Reduces the cooldown of {s} by {v}%.", spell_cast: "Reduces the cast time of {s} by {v}%.",
  spell_cost: "Reduces the cost of {s} by {v}%.", spell_duration: "Increases the duration of {s} by {v}%.", spell_range: "Increases the range of {s} by {v}%.",
};
/** What the rules of a talent say in words, a sentence each. */
export function autoText(rules: Entry[], types: EffectTypeRule[]): string {
  return rules.map((rule) => {
    const type = types.find((t) => t.type === rule.type), value = Number(rule.value) || 0, said = `{${Math.abs(value)}}`;
    if (rule.type === "stat") {
      const label = type?.fields.find((f) => f.key === "stat")?.options?.find((o) => o.value === rule.stat)?.label ?? labelOf(rule.stat);
      return `${value < 0 ? "Lowers" : "Raises"} ${shapeEntry(label).toLowerCase()} by ${said}%.`;
    }
    const about = ABOUT_SPELL[rule.type];
    return about && rule.spell ? about.replace("{s}", labelOf(rule.spell)).replace("{v}", said) : type?.summary ?? "";
  }).filter(Boolean).join(" ");
}

/** Changes the rules of a talent. Its text follows them, unless someone wrote their own. */
export function writeText(o: TalentOption, types: EffectTypeRule[], change: () => void): void {
  const own = o.text.trim() !== "" && o.text !== autoText(o.rules, types);
  change();
  if (!own) o.text = autoText(o.rules, types);
}

/** Moves a talent, without the lines that would no longer lead down. */
export function moveTo(tree: TalentTree, node: Talent, row: number, column: number): void {
  Object.assign(node, { row, column });
  const rowOf = new Map(tree.nodes.map((n) => [n.id, n.row]));
  for (const n of tree.nodes) n.needs = n.needs.filter((id) => (rowOf.get(id) ?? Infinity) < n.row);
}

export function removeTalent(tree: TalentTree, id: string): void {
  tree.nodes = tree.nodes.filter((n) => n.id !== id);
  for (const n of tree.nodes) n.needs = n.needs.filter((other) => other !== id);
}

/** The free place nearest to a talent, or null in a full tree. */
export function freePlace(tree: TalentTree, near: Talent, limits: TalentLimits): { row: number; column: number } | null {
  let best: { row: number; column: number } | null = null, least = Infinity;
  for (let row = 1; row <= limits.rows; row++) {
    for (let column = 1; column <= limits.columns; column++) {
      const far = Math.abs(row - near.row) * 1.1 + Math.abs(column - near.column);
      if (far >= least || tree.nodes.some((n) => n.row === row && n.column === column)) continue;
      best = { row, column };
      least = far;
    }
  }
  return best;
}

/** What is wrong with a tree. What only the server knows it says itself. */
export function talentErrors(tree: TalentTree | undefined, data: Data): Record<string, string> {
  const errors: Record<string, string> = {}, limits = data.talentLimits;
  if (!tree || !limits) return errors;
  const whole = (path: string, value: unknown, label: string, min: number, max: number) => {
    if (!Number.isInteger(value) || Number(value) < min || Number(value) > max) errors[path] = `${label} must be a whole number from ${min} to ${max}.`;
  };
  tree.gates.forEach((g, i) => {
    whole(`talents.gates.${i}.row`, g.row, "The row", 2, limits.rows);
    whole(`talents.gates.${i}.points`, g.points, "The points", 1, 1000);
    if (tree.gates.findIndex((other) => other.row === g.row) < i) errors[`talents.gates.${i}.row`] = "There is a gate at that row already.";
  });
  tree.nodes.forEach((n, i) => {
    whole(`talents.nodes.${i}.ranks`, n.ranks, "The ranks", 1, limits.ranks);
    n.options.forEach((o, j) => {
      const at = `talents.nodes.${i}.options.${j}`;
      if (!text(o.name).trim()) errors[`${at}.name`] = "Name is required.";
      o.spells.forEach((e, k) => {
        if (!e.spell) errors[`${at}.spells.${k}`] = "Pick a spell.";
        else if (!data.spells.some((s) => s.name === e.spell)) errors[`${at}.spells.${k}`] = `${e.spell} is not a spell (any more).`;
        else if (o.spells.findIndex((other) => lower(other.spell) === lower(e.spell)) < k) errors[`${at}.spells.${k}`] = `${e.spell} is in the list twice.`;
        whole(`${at}.spells.${k}.level`, e.level, "The level", 1, data.levelMax);
      });
      Object.assign(errors, entryErrors(list(data.talentTypes), o.rules, { path: `${at}.rules`, max: limits.rules, words: TALENT_WORDS, particles: list(data.particles), spells: data.spells.map((s) => s.name) }));
    });
  });
  return errors;
}

/** What is wrong with the spells a class or a subclass learns. */
export function spellErrors(entries: ClassSpell[], data: Data, owner: "class" | "subclass"): Record<string, string> {
  const errors: Record<string, string> = {};
  if (entries.length > data.spellsMax) errors.spells = `A ${owner} learns ${data.spellsMax} spells at most.`;
  const seen = new Set<string>();
  entries.forEach((entry, i) => {
    const key = `spells.${i}`;
    if (!entry.spell) errors[`${key}.spell`] = "Pick a spell.";
    else if (!data.spells.some((s) => s.name === entry.spell)) errors[`${key}.spell`] = `${entry.spell} is not a spell (any more).`;
    else if (seen.has(lower(entry.spell))) errors[`${key}.spell`] = `${entry.spell} is in the list twice.`;
    if (!Number.isInteger(entry.level) || entry.level < 1 || entry.level > data.levelMax) errors[`${key}.level`] = `The level must be a whole number from 1 to ${data.levelMax}.`;
    seen.add(lower(entry.spell));
  });
  return errors;
}

/** `kept`: the look as saved. A particle in it may have been deleted since, and does not stop a save. */
export function lookError(look: unknown, data: SubclassData, kept: unknown): string | null {
  const gone = knowsLooks(data) ? missingParticle(look, [...data.particles!, ...particleNames(kept)]) : undefined;
  return gone ? `Particle "${gone}" does not exist.` : null;
}

/** The server's checks of a subclass, run here first. The server runs them again and is the one that counts. */
export function subclassErrors(s: Subclass, data: Data): Record<string, string> {
  const errors: Record<string, string> = {};
  const long = (key: "role" | "description" | "passive_name" | "passive_text", label: string, max: number | undefined) => {
    if (max !== undefined && text(s[key]).trim().length > max) errors[key] = `${label} must be ${max} characters or fewer.`;
  };
  const name = text(s.name).trim();
  if (!name) errors.name = "Name is required.";
  else if (name.length > data.nameMax) errors.name = `Name must be ${data.nameMax} characters or fewer.`;
  else if (subclassesOf(data, s.class_id).some((other) => other.id !== s.id && lower(other.name) === lower(name))) errors.name = "This class already has a subclass with that name.";
  long("role", "Role", data.roleMax);
  long("description", "Description", data.descriptionMax);
  long("passive_name", "Passive name", data.nameMax);
  long("passive_text", "Passive text", data.passiveTextMax);
  const { resource } = s;
  if (resource) {
    const called = text(resource.name).trim();
    if (!called) errors["resource.name"] = "The resource needs a name.";
    else if (called.length > data.nameMax) errors["resource.name"] = `Name must be ${data.nameMax} characters or fewer.`;
    const most = numberError(resource.max, { label: "Most at once", min: 1, max: data.resourceMax });
    if (most) errors["resource.max"] = most;
    if (!/^#[0-9a-f]{6}$/i.test(text(resource.color))) errors["resource.color"] = "Pick a color. One looks like #3b82f6.";
    const decay = Number(resource.decaySeconds);
    if (!Number.isFinite(decay) || decay < 0) errors["resource.decaySeconds"] = "The seconds must be a number, 0 or more.";
  }
  const look = lookError(s.look, data, subclassesOf(data, s.class_id).find((held) => held.id === s.id)?.look);
  if (look) errors.look = look;
  Object.assign(errors, styleErrors(s.look_style, data.nameMax));
  return {
    ...errors, ...spellErrors(s.spells, data, "subclass"), ...talentErrors(s.talents, data),
    ...entryErrors(list(data.passiveTypes), s.passives, {
      path: "passives", max: data.passivesMax ?? 10, words: RULE_WORDS, particles: list(data.particles), spells: data.spells.map((spell) => spell.name),
    }),
  };
}

/** Which tab of a subclass a field is on. */
export function subclassTabOf(path: string): "general" | "passive" | "resource" | "spells" | "talents" {
  if (path.startsWith("talents")) return "talents";
  if (path.startsWith("passive")) return "passive";
  if (path.startsWith("resource")) return "resource";
  return path.startsWith("spells") ? "spells" : "general";
}

/** A subclass in a few words, for its line in the list. */
export function subclassNote(s: Subclass): string {
  const spells = s.spells.length === 0 ? "no spells" : `${s.spells.length} ${s.spells.length === 1 ? "spell" : "spells"}`;
  return [text(s.role).trim(), spells, ...(s.talents?.nodes.length ? [`${s.talents.nodes.length} ${s.talents.nodes.length === 1 ? "talent" : "talents"}`] : []), ...(s.resource ? [s.resource.name] : [])].filter(Boolean).join(" · ");
}

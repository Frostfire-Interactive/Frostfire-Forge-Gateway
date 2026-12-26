// The lists of effects the editors hold: what a spell does when it lands, and what a subclass's passive does. The server
// sends the types there are and the fields of each, so no type is named here but the two that share a timer. No imports,
// so the tests load it alone. ruleform.ts draws the list.

/** Limits of a numeric field, as the server sends and enforces them. */
export interface NumberRule {
  label: string;
  min?: number;
  max?: number;
  /** Decimal places kept; 0 for whole numbers. */
  decimals?: number;
}

export interface EffectFieldRule extends NumberRule {
  key: string;
  hint: string;
  /** None: a number, unless the key is "stackable" or "target_particles". */
  kind?: "choice" | "flag" | "spell" | "color" | "creature";
  /** For "choice". */
  options?: Array<{ value: string; label: string }>;
  initial?: number | boolean | string;
  /** Only used, and only shown, while the effect's "stackable" is on. */
  whenStackable?: boolean;
  /** Only used, and only shown, while that field has one of the values. */
  whenOption?: { key: string; values: string[] };
  /** A number that can be left out, which is the same as 0. */
  optional?: boolean;
}

export interface EffectTypeRule {
  type: string;
  label: string;
  summary: string;
  fields: EffectFieldRule[];
  /** More than one is allowed, each with another value of this field. */
  repeatable?: string;
  /** And several with the same, each with another value of this one. */
  repeatableBy?: string;
}

export type Entry = Record<string, any>;

/** What an entry of the list is called, and what the list belongs to: "effect" of a "spell". */
export interface ListWords { one: string; owner: string }

/** Damage and healing over time share one timer per spell: a spell has one or the other. */
const PERIODIC_TYPES = ["damage_over_time", "heal_over_time"];

const lower = (s: unknown): string => String(s ?? "").toLowerCase();

/** Blank counts as 0, as it does on the server. */
export function toNumber(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") return Number(value);
  return NaN;
}

/** The server's own check, repeated here so a slip is caught before the round trip. */
export function numberError(value: unknown, rule: NumberRule): string | null {
  const n = toNumber(value);
  const decimals = rule.decimals ?? 0;
  if (!Number.isFinite(n)) return `${rule.label} must be a number.`;
  if (decimals === 0 && !Number.isInteger(n)) return `${rule.label} must be a whole number.`;
  const scaled = n * 10 ** decimals;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-9) return `${rule.label} can have at most ${decimals} decimal places.`;
  const min = rule.min ?? 0;
  const max = rule.max ?? Number.MAX_SAFE_INTEGER;
  if (n < min || n > max) return `${rule.label} must be between ${min} and ${max}.`;
  return null;
}

/** The names in a comma-separated list, each once. */
export function particleNames(value: unknown): string[] {
  const names: string[] = [];
  for (const part of String(value ?? "").split(",")) {
    const name = part.trim();
    if (name && !names.some((n) => lower(n) === lower(name))) names.push(name);
  }
  return names;
}

/** The first name of a particle list that is no particle. */
export const missingParticle = (value: unknown, known: string[]): string | undefined =>
  particleNames(value).find((name) => !known.some((k) => lower(k) === lower(name)));

export const typeRule = (types: EffectTypeRule[], type: unknown): EffectTypeRule | undefined => types.find((rule) => rule.type === type);

export const isColor = (value: unknown): boolean => /^#[0-9a-f]{6}$/i.test(String(value ?? ""));

const isFlag = (field: EffectFieldRule): boolean => field.kind === "flag" || field.key === "stackable";

function inUse(field: EffectFieldRule, fields: EffectFieldRule[], entry: Entry): boolean {
  if (field.whenStackable && entry.stackable !== true) return false;
  const when = field.whenOption;
  if (!when) return true;
  if (!when.values.includes(String(entry[when.key] ?? ""))) return false;
  // The field it depends on may itself be one that is not used now.
  const rest = fields.filter((other) => other !== field);
  const other = rest.find((one) => one.key === when.key);
  return !other || inUse(other, rest, entry);
}

/** The fields an entry uses as it stands: those shown, checked and sent. */
export const usedFields = (rule: EffectTypeRule, entry: Entry): EffectFieldRule[] => rule.fields.filter((field) => inUse(field, rule.fields, entry));

/** Whether other parts of the form follow this field, so that it is drawn again when the field changes. */
export const steers = (rule: EffectTypeRule, key: string): boolean =>
  key === "stackable" || rule.repeatable === key || rule.fields.some((field) => field.whenOption?.key === key);

/** An entry with only the fields it uses: what the server stores. */
export function cleanEntry(rule: EffectTypeRule | undefined, entry: Entry): Entry {
  const clean: Entry = { type: String(entry?.type ?? ""), value: 0 };
  if (!rule) return clean;
  for (const field of usedFields(rule, entry)) {
    if (isFlag(field)) {
      if (entry[field.key] === true) clean[field.key] = true;
    } else if (field.key === "target_particles") {
      const names = particleNames(entry.target_particles);
      if (names.length) clean.target_particles = names.join(",");
    } else if (field.kind === "color") {
      if (entry[field.key]) clean[field.key] = String(entry[field.key]);
    } else if (field.kind) {
      // (a choice of nothing is left out, where there is one)
      const held = String(entry[field.key] ?? "");
      if (held || !field.optional && !field.options?.some((option) => option.value === "")) clean[field.key] = held;
    } else {
      const amount = toNumber(entry[field.key]);
      if (amount || !field.optional) clean[field.key] = amount;
    }
  }
  return clean;
}

export const cleanEntries = (types: EffectTypeRule[], entries: Entry[]): Entry[] => entries.map((entry) => cleanEntry(typeRule(types, entry?.type), entry));

/** What a choice can be set to: where the type is repeatable by it, not what another entry of the type already has. */
export function openOptions(rule: EffectTypeRule, field: EffectFieldRule, others: Entry[]): Array<{ value: string; label: string }> {
  const options = field.options ?? [];
  if (rule.repeatable !== field.key || rule.repeatableBy) return options;
  const taken = others.filter((other) => other.type === rule.type).map((other) => String(other[field.key] ?? ""));
  return options.filter((option) => !taken.includes(option.value));
}

/** The types that can still be added, or that the entry at `index` can be changed to. */
export function freeTypes(types: EffectTypeRule[], entries: Entry[], index = -1): EffectTypeRule[] {
  const others = entries.filter((_, i) => i !== index);
  const periodic = others.some((other) => PERIODIC_TYPES.includes(other.type));
  return types.filter((rule) => {
    if (periodic && PERIODIC_TYPES.includes(rule.type)) return false;
    if (!others.some((other) => other.type === rule.type)) return true;
    const by = rule.fields.find((field) => field.key === rule.repeatable);
    return !!by && (by.kind !== "choice" || openOptions(rule, by, others).length > 0);
  });
}

/** A fresh entry of a type with that type's starting values. `keep`: the entry it takes the place of, whose particles stay. */
export function blankEntry(rule: EffectTypeRule, others: Entry[] = [], keep: Entry = {}): Entry {
  const entry: Entry = { type: rule.type };
  for (const field of rule.fields) {
    if (field.key === "target_particles") {
      if (keep.target_particles) entry.target_particles = keep.target_particles;
    } else if (field.initial !== undefined) entry[field.key] = field.initial;
    if (field.kind === "choice" && field.key === rule.repeatable) {
      const open = openOptions(rule, field, others);
      if (!open.some((option) => option.value === entry[field.key])) entry[field.key] = open[0]?.value;
    }
  }
  return entry;
}

/** Gives the fields a choice has just brought into view their starting values. */
export function fillShown(rule: EffectTypeRule, entry: Entry): void {
  for (const field of usedFields(rule, entry)) {
    if (field.whenOption && entry[field.key] === undefined && field.initial !== undefined) entry[field.key] = field.initial;
  }
}

/** An entry in a few words: its type and, where there can be several of it, which one it is. */
export function entryName(types: EffectTypeRule[], entry: Entry): string {
  const rule = typeRule(types, entry?.type);
  if (!rule) return String(entry?.type ?? "");
  const by = rule.fields.find((field) => field.key === rule.repeatable);
  const held = by && String(entry[by.key] ?? "");
  return held ? `${rule.label} (${by.options?.find((option) => option.value === held)?.label ?? held})` : rule.label;
}

export interface EntryChecks {
  /** What the problems are reported under: "effects" gives "effects.0.value". */
  path: string;
  max: number;
  words: ListWords;
  particles: string[];
  spells: string[];
  creatures?: string[];
}

/** The server's checks of a list, run here first. The server runs them again and is the one that counts. */
export function entryErrors(types: EffectTypeRule[], entries: Entry[], checks: EntryChecks): Record<string, string> {
  const errors: Record<string, string> = {};
  const add = (field: string, message: string) => {
    errors[field] ??= message;
  };
  const { words } = checks;
  if (entries.length > checks.max) add(checks.path, `A ${words.owner} can have at most ${checks.max} ${words.one}s.`);
  const seen = new Set<string>();
  const values = new Set<string>();
  entries.forEach((entry, index) => {
    const at = `${checks.path}.${index}`;
    const rule = typeRule(types, entry?.type);
    if (!rule) return add(`${at}.type`, `${words.one.charAt(0).toUpperCase()}${words.one.slice(1)} type is not valid.`);
    if (rule.repeatable) {
      const held = `${rule.type}:${lower(entry[rule.repeatable])}${rule.repeatableBy ? `:${lower(entry[rule.repeatableBy])}` : ""}`;
      const by = rule.fields.find((field) => field.key === rule.repeatable);
      if (values.has(held)) add(`${at}.${rule.repeatable}`, `Another ${rule.label} ${words.one} has the same ${by?.label ?? rule.repeatable}. Pick a different one, or remove this one.`);
      values.add(held);
    } else if (seen.has(rule.type)) add(`${at}.type`, `Only one ${rule.label} ${words.one} per ${words.owner}: a second one replaces the first.`);
    else if (PERIODIC_TYPES.includes(rule.type) && PERIODIC_TYPES.some((type) => seen.has(type))) {
      add(`${at}.type`, `A ${words.owner} cannot both damage and heal over time: they share one timer and the second replaces the first.`);
    }
    seen.add(rule.type);
    for (const field of usedFields(rule, entry)) {
      const path = `${at}.${field.key}`;
      if (isFlag(field)) continue;
      if (field.key === "target_particles") {
        const gone = missingParticle(entry.target_particles, checks.particles);
        if (gone) add(path, `Particle "${gone}" does not exist.`);
      } else if (field.kind === "color") {
        if (entry[field.key] && !isColor(entry[field.key])) add(path, "Pick a color. One looks like #3b82f6.");
      } else if (field.kind === "choice") {
        if (!field.options?.some((option) => option.value === String(entry[field.key] ?? ""))) add(path, `${field.label}: pick one of the choices.`);
      } else if (field.kind === "spell") {
        const spell = String(entry[field.key] ?? "");
        if (!spell) {
          if (!field.optional) add(path, "Pick a spell.");
        }
        else if (!checks.spells.some((known) => lower(known) === lower(spell))) add(path, `${spell} is not a spell (any more).`);
      } else if (field.kind === "creature") {
        const creature = String(entry[field.key] ?? "");
        if (!creature) add(path, "Pick a creature.");
        else if (!checks.creatures?.some((known) => lower(known) === lower(creature))) add(path, `${creature} is not a creature (any more).`);
      } else {
        const message = numberError(entry[field.key], field);
        if (message) add(path, message);
      }
    }
  });
  return errors;
}

/** A label's unit apart from it, to be written inside the field: "Duration (seconds)" and "Slow %". */
export function unitOf(label: string): { label: string; unit?: string } {
  const worded = /^(.*\S)\s+\((seconds|pixels)\)$/.exec(label);
  if (worded) return { label: worded[1], unit: worded[2] };
  const percent = /^(.*\S)\s+%$/.exec(label);
  return percent ? { label: percent[1], unit: "%" } : { label };
}

/** The limits of a number as the field's own: the browser's arrows and its own check follow them. */
export function numberLimits(rule?: NumberRule): { min?: number; max?: number; step?: number } {
  if (!rule) return {};
  return { min: rule.min, max: rule.max, step: (rule.decimals ?? 0) > 0 ? 0.1 : 1 };
}

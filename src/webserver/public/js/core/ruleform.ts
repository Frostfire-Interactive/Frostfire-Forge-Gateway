import {
  blankEntry, entryName, fillShown, freeTypes, numberLimits, openOptions, steers, typeRule, unitOf, usedFields,
  type EffectFieldRule, type EffectTypeRule, type Entry, type ListWords,
} from "./effectrules.js";
import type { AssetOption, Field } from "./toolfields.js";
import { button, card, el, empty, forbid, icon, iconButton } from "./toolkit.js";

// A list of effects as cards: a spell's in the spell editor, a subclass's passive in the class editor. The types and
// their fields come from the server; effectrules.ts holds what can be worked out without the page.

export interface RuleForm {
  /** The list itself, changed in place. */
  entries: Entry[];
  types: EffectTypeRule[];
  max: number;
  /** What its fields are reported under: "effects" gives "effects.0.value". */
  path: string;
  words: ListWords;
  /** Said while the list is empty. */
  none: { title: string; text: string };
  particles: string[];
  spells(): AssetOption[];
  /** The names of the creatures there are, for what calls some. */
  creatures?(): string[];
  /** The problems by field, those of entries that moved taken out in place. */
  errors: Record<string, string>;
  readOnly?: boolean;
  /** Draws one field with the editor's own error, limits and what follows a change. */
  field(field: Field, target: Entry, path: string, onChange?: () => void): HTMLElement;
  /** An entry was added, moved or removed: there is something to save, and the page is drawn again. */
  changed(): void;
}

/** A field that lists particles by name. */
export function particlesField(key: string, label: string, hint: string, known: string[]): Field {
  return {
    key, label, hint, type: "list", noun: "particle", noIcons: true,
    assets: () => known.map((name) => ({ value: name, label: name })),
    known: (name) => known.some((k) => k.toLowerCase() === name.toLowerCase()),
  };
}

const capital = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** One of the server's fields as the form draws it. */
export function ruleField(form: RuleForm, rule: EffectTypeRule, field: EffectFieldRule, others: Entry[]): Field {
  const { key, label, hint } = field;
  const rerender = steers(rule, key);
  if (key === "target_particles") return particlesField(key, label, hint, form.particles);
  if (key === "stackable") return { key, label, hint, type: "switch", rerender };
  if (field.kind === "flag") return { key, label, hint, type: "checkbox", rerender };
  if (field.kind === "choice") return { key, label, hint, type: "select", asText: true, options: () => openOptions(rule, field, others), rerender };
  if (field.kind === "color") return { key, label, hint, type: "color", emptyColor: "#000000", clearLabel: "No color" };
  if (field.kind === "spell") return { key, label, hint, type: "asset", fallback: "wand", assets: () => [...(field.optional ? [{ value: "", label: "None" }] : []), ...form.spells()], rerender };
  if (field.kind === "creature") return { key, label, hint, type: "asset", noIcons: true, searchFirst: true, assets: () => (form.creatures?.() ?? []).map((name) => ({ value: name, label: name })), rerender };
  return { key, type: "number", hint, rerender, ...unitOf(label), ...numberLimits(field) };
}

function forget(form: RuleForm, under: string): void {
  for (const path of Object.keys(form.errors)) if (path === under || path.startsWith(`${under}.`)) delete form.errors[path];
}

/** Move up, move down and remove, in an entry card's header. */
function actions(form: RuleForm, index: number): HTMLElement[] {
  const { entries, words } = form;
  const act = (name: "arrowUp" | "arrowDown" | "trash", label: string, enabled: boolean, change: () => void) => {
    const btn = iconButton(name, label, () => {
      change();
      // Positions changed, so the problems reported by position no longer line up.
      forget(form, form.path);
      form.changed();
    }, { danger: name === "trash", size: 15 });
    btn.disabled = !enabled;
    return btn;
  };
  const swap = (a: number, b: number) => {
    [entries[a], entries[b]] = [entries[b], entries[a]];
  };
  return [
    act("arrowUp", `Move ${words.one} ${index + 1} up`, index > 0, () => swap(index, index - 1)),
    act("arrowDown", `Move ${words.one} ${index + 1} down`, index < entries.length - 1, () => swap(index, index + 1)),
    act("trash", `Remove ${words.one} ${index + 1}`, true, () => entries.splice(index, 1)),
  ];
}

/** The types an entry can be changed to, with its own first if the game no longer knows it. */
function typeOptions(form: RuleForm, index: number): Array<{ value: string; label: string }> {
  const type = String(form.entries[index]?.type ?? "");
  const options = freeTypes(form.types, form.entries, index).map((rule) => ({ value: rule.type, label: rule.label }));
  if (type && !options.some((option) => option.value === type)) {
    options.unshift({ value: type, label: typeRule(form.types, type)?.label ?? `${type} (unknown)` });
  }
  return options;
}

/** The entries, one card each in the order they are applied, and the button that adds one. */
export function renderRuleForm(main: HTMLElement, form: RuleForm): void {
  const { entries, types, words, path } = form;
  if (entries.length === 0) empty(main.appendChild(el("section", "tl-card")), "sparkle", form.none.title, form.none.text);

  entries.forEach((entry, index) => {
    const at = `${path}.${index}`;
    const rule = typeRule(types, entry.type);
    const others = entries.filter((_, i) => i !== index);
    const part = card(
      main, `${capital(words.one)} ${index + 1} · ${rule ? entryName(types, entry) : "Unknown type"}`,
      rule ? rule.summary : `The game does not know this ${words.one} type. Pick another, or remove it.`,
    );
    part.tools.append(...actions(form, index));
    const grid = el("div", "tl-fields");
    part.body.appendChild(grid);
    grid.appendChild(form.field(
      { key: "type", label: "Type", type: "select", options: () => typeOptions(form, index), rerender: true },
      entry, `${at}.type`,
      // A different type reads different fields: start from that type's own values.
      () => {
        const next = typeRule(types, entry.type);
        const fresh = next ? blankEntry(next, others, entry) : { type: entry.type };
        for (const key of Object.keys(entry)) delete entry[key];
        Object.assign(entry, fresh);
        forget(form, at);
      },
    ));
    if (!rule) return;
    for (const field of usedFields(rule, entry)) {
      grid.appendChild(form.field(ruleField(form, rule, field, others), entry, `${at}.${field.key}`, () => fillShown(rule, entry)));
    }
  });

  if (form.readOnly) return;
  const free = freeTypes(types, entries);
  const add = button(`Add ${words.one}`, () => {
    entries.push(blankEntry(free[0], entries));
    form.changed();
  }, { icon: "plus", add: true });
  main.appendChild(add);
  const why = entries.length >= form.max ? `A ${words.owner} can have at most ${form.max} ${words.one}s.`
    : types.length === 0 ? `The game server offers no ${words.one} types.`
    : free.length === 0 ? `Every ${words.one} type is already on this ${words.owner}.` : "";
  if (!why) return;
  forbid(add, why);
  const said = el("p", "tl-why");
  said.append(icon("lock", 13), el("span", "", why));
  main.appendChild(said);
}

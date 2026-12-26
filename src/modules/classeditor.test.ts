import { describe, expect, test } from "bun:test";
import {
  blankResource, blankSubclass, knowsLooks, knowsSubclasses, lookError, spellErrors, styleDraft, styleErrors, subclassDraft, subclassErrors, subclassesOf, subclassNote, subclassPacket, subclassTabOf, type ClassLimits, type Subclass, type SubclassData,
} from "../webserver/public/js/core/classeditorrules.ts";
import type { EffectTypeRule } from "../webserver/public/js/core/effectrules.ts";

// The class editor's subclasses: what each save sends, the server's checks run first, and a server from before them.

const passiveTypes: EffectTypeRule[] = [{ type: "gain", label: "Gain", summary: "", fields: [{ key: "value", label: "Amount", hint: "", min: 1, max: 10, initial: 1 }] }];
const before: ClassLimits & SubclassData & { spells: Array<{ name: string }> } = { nameMax: 45, descriptionMax: 500, spellsMax: 3, levelMax: 1000, spells: [{ name: "Ice Bolt" }, { name: "Frost" }] };
const saved: Subclass = {
  id: 7, class_id: 1, name: "Cold", role: "Damage", description: "", passive_name: "Chill", passive_text: "Colder.", passives: [{ type: "gain", value: 2 }],
  resource: { name: "Shards", max: 5, color: "#3b82f6", decaySeconds: 10 }, spells: [{ spell: "Ice Bolt", level: 10 }], look: "Smoke",
};
const data = {
  ...before, subclasses: [saved, { ...saved, id: 8, class_id: 2, name: "Warm" }], roles: ["Damage"], particles: ["Smoke"], passiveTypes,
  passivesMax: 2, subclassesMax: 4, roleMax: 20, resourceMax: 50, passiveTextMax: 100,
};
const draft = (over: Partial<Subclass> = {}): Subclass => ({ ...subclassDraft(saved), ...over });

test("a server from before subclasses sends none of it, and nothing is asked of it", () => {
  expect([knowsSubclasses(before), knowsLooks(before)]).toEqual([false, false]);
  expect(subclassesOf(before, 1)).toEqual([]);
  expect(lookError("Anything", before, "")).toBeNull();
  expect([knowsSubclasses(data), knowsLooks(data)]).toEqual([true, true]);
});

test("a class lists its own subclasses, and a class not saved yet has none", () => {
  expect(subclassesOf(data, 1).map((s) => s.name)).toEqual(["Cold"]);
  expect(subclassesOf(data, null)).toEqual([]);
});

test("a subclass is edited as a copy, with what the server left out filled in", () => {
  const copy = subclassDraft(saved);
  copy.passives[0].value = 9;
  expect(saved.passives[0].value).toBe(2);
  expect(subclassDraft({ id: 1, class_id: 1, name: "Bare" } as Subclass)).toMatchObject({ passives: [], spells: [], resource: null, look: "" });
});

describe("saving a subclass", () => {
  test("sends all of it, tidied", () => {
    expect(subclassPacket(draft({ name: " Cold ", passives: [{ type: "gain", value: "2", old: 1 }] }), passiveTypes)).toEqual({
      ...saved, passives: [{ type: "gain", value: 2 }],
    });
  });

  test("a new one has no id, and one without a resource sends none", () => {
    expect(subclassPacket(blankSubclass(1), passiveTypes)).toMatchObject({ id: null, class_id: 1, resource: null, look: "" });
  });
});

describe("the checks before saving", () => {
  test("nothing is wrong with a good one, nor with a new one", () => {
    expect(subclassErrors(draft(), data)).toEqual({});
    expect(subclassErrors(blankSubclass(1), data)).toEqual({});
  });

  test("a name is needed once in a class, and can be used again in another", () => {
    expect(subclassErrors(draft({ name: " " }), data).name).toBe("Name is required.");
    expect(subclassErrors(draft({ id: null, name: "cold" }), data).name).toContain("already has a subclass");
    expect(subclassErrors(draft({ name: "Warm" }), data)).toEqual({});
  });

  test("each problem is under the key the server uses for it", () => {
    const wrong = draft({
      role: "x".repeat(21), passive_text: "x".repeat(101), passives: [{ type: "gain", value: 0 }], resource: { name: "", max: 51, color: "blue", decaySeconds: -1 },
      spells: [{ spell: "Gone", level: 0 }], look: "Fog",
    });
    expect(Object.keys(subclassErrors(wrong, data)).sort()).toEqual([
      "look", "passive_text", "passives.0.value", "resource.color", "resource.decaySeconds", "resource.max", "resource.name", "role", "spells.0.level", "spells.0.spell",
    ]);
  });

  test("a particle deleted since the look was saved does not stop a save, a new unknown one does", () => {
    const gone = { ...data, particles: [] };
    expect(subclassErrors(draft(), gone)).toEqual({});
    expect(subclassErrors(draft({ look: "Smoke, Fog" }), gone).look).toBe('Particle "Fog" does not exist.');
    expect(subclassErrors(draft({ id: null, name: "Copy" }), gone).look).toBe('Particle "Smoke" does not exist.');
  });

  test("a new resource only waits for its name", () => {
    expect(Object.keys(subclassErrors(draft({ resource: blankResource(data) }), data))).toEqual(["resource.name"]);
    expect(blankResource(data).max).toBe(50);
  });

  test("a class and a subclass share the checks of their spells", () => {
    const twice = [{ spell: "Frost", level: 1 }, { spell: "Frost", level: 2 }, { spell: "", level: 1 }, { spell: "Ice Bolt", level: 1 }];
    expect(spellErrors(twice, data, "class")).toEqual({ spells: "A class learns 3 spells at most.", "spells.1.spell": "Frost is in the list twice.", "spells.2.spell": "Pick a spell." });
    expect(spellErrors(twice, data, "subclass").spells).toBe("A subclass learns 3 spells at most.");
  });
});

test("a look has a name, a color and a transparency, and a server from before them sends none and is sent none", () => {
  expect(subclassDraft(saved).look_style).toBeUndefined();
  expect("look_style" in subclassPacket(draft(), passiveTypes)).toBe(false);
  const style = styleDraft({ name: "Shade", color: "#201040", strength: 70, transparency: 25, edge: "#7a3fe0", edge_strength: 50 });
  expect(subclassPacket(draft({ look_style: style }), passiveTypes)).toMatchObject({ look_style: style });
  expect(styleErrors(style, 45)).toEqual({});
  expect(Object.keys(styleErrors(styleDraft({ eyes: "green", eyes_strength: 101 }), 45)).sort()).toEqual(["look_style.eyes", "look_style.eyes_strength"]);
  expect(Object.keys(styleErrors(styleDraft({ name: "x".repeat(46), color: "blue", strength: 101, transparency: 91 }), 45)).sort())
    .toEqual(["look_style.color", "look_style.name", "look_style.strength", "look_style.transparency"]);
});

test("a problem is shown on the tab its field is on", () => {
  expect(["name", "look", "passive_name", "passives.0.value", "resource.max", "spells.2"].map(subclassTabOf)).toEqual(["general", "general", "passive", "passive", "resource", "spells"]);
});

test("the list says what each is for in a few words", () => {
  expect(subclassNote(saved)).toBe("Damage · 1 spell · Shards");
  expect(subclassNote(blankSubclass(1))).toBe("no spells");
});

import { describe, expect, test } from "bun:test";
import {
  blankEntry, cleanEntries, cleanEntry, entryErrors, entryName, fillShown, freeTypes, openOptions, steers, unitOf, usedFields, type EffectTypeRule,
} from "../webserver/public/js/core/effectrules.ts";

// The effect lists of the spell editor and the passive rules of the class editor: which fields an entry uses, what is sent
// of it, and what can still be added. The types come from the server, so the ones here are made up.

const periodic = (type: string, label: string): EffectTypeRule => ({
  type, label, summary: "", fields: [
    { key: "value", label: "Per tick", hint: "", min: 1, max: 100, initial: 5 },
    { key: "stackable", label: "Stacks", hint: "", initial: false },
    { key: "max_stacks", label: "Most stacks", hint: "", min: 1, max: 100, initial: 5, whenStackable: true },
    { key: "target_particles", label: "Particles", hint: "" },
  ],
});
const change: EffectTypeRule = {
  type: "change", label: "Change", summary: "", repeatable: "stat", fields: [
    { key: "stat", label: "Stat", hint: "", kind: "choice", initial: "speed", options: [{ value: "speed", label: "Walking speed" }, { value: "armor", label: "Armor" }] },
    { key: "value", label: "Change %", hint: "", min: -90, max: 500, initial: 20 },
  ],
};
const when: EffectTypeRule = {
  type: "when", label: "When", summary: "", fields: [
    { key: "state", label: "State", hint: "", kind: "choice", options: [{ value: "slowed", label: "Slowed" }, { value: "low", label: "Low health" }] },
    { key: "threshold", label: "Below %", hint: "", min: 1, max: 99, initial: 35, whenOption: { key: "state", values: ["low"] } },
    { key: "required", label: "Only then", hint: "", kind: "flag" },
  ],
};
const again: EffectTypeRule = { type: "again", label: "Again", summary: "", fields: [{ key: "spell", label: "Spell", hint: "", kind: "spell" }] };
const types = [periodic("damage_over_time", "Damage over time"), periodic("heal_over_time", "Heal over time"), change, when, again];
const checks = { path: "effects", max: 10, words: { one: "effect", owner: "spell" }, particles: ["Smoke"], spells: ["Ice Bolt"] };

describe("the fields an entry uses", () => {
  test("a field that waits for a choice is there only while the choice is made", () => {
    expect(usedFields(when, { type: "when", state: "slowed", threshold: 20 }).map((f) => f.key)).toEqual(["state", "required"]);
    expect(usedFields(when, { type: "when", state: "low" }).map((f) => f.key)).toEqual(["state", "threshold", "required"]);
  });

  test("a field that waits for one that is itself not used is not used either", () => {
    const chain: EffectTypeRule = {
      type: "c", label: "", summary: "", fields: [
        { key: "a", label: "", hint: "", kind: "choice" },
        { key: "b", label: "", hint: "", kind: "choice", whenOption: { key: "a", values: ["1"] } },
        { key: "c", label: "", hint: "", whenOption: { key: "b", values: ["2"] } },
      ],
    };
    expect(usedFields(chain, { a: "0", b: "2" }).map((f) => f.key)).toEqual(["a"]);
    expect(usedFields(chain, { a: "1", b: "2" }).map((f) => f.key)).toEqual(["a", "b", "c"]);
  });

  test("a field that comes into view gets its starting value, and keeps one it has", () => {
    const entry: Record<string, unknown> = { type: "when", state: "low" };
    fillShown(when, entry);
    expect(entry.threshold).toBe(35);
    entry.threshold = null;
    fillShown(when, entry);
    expect(entry.threshold).toBeNull();
  });

  test("the form is drawn again for the fields others follow", () => {
    expect([steers(when, "state"), steers(when, "threshold"), steers(change, "stat"), steers(types[0], "stackable")]).toEqual([true, false, true, true]);
  });
});

describe("what is sent", () => {
  test("the fields from before are sent as they were", () => {
    expect(cleanEntry(types[0], { type: "damage_over_time", value: "5", stackable: false, max_stacks: 5, target_particles: "Smoke, smoke,", old: 1 }))
      .toEqual({ type: "damage_over_time", value: 5, target_particles: "Smoke" });
    expect(cleanEntry(types[0], { type: "damage_over_time", value: 5, stackable: true, max_stacks: 3 }))
      .toEqual({ type: "damage_over_time", value: 5, stackable: true, max_stacks: 3 });
  });

  test("a choice and a spell go as text, a flag only while it is on, and a hidden field not at all", () => {
    expect(cleanEntries(types, [
      { type: "when", state: "slowed", threshold: 35, required: true }, { type: "when", state: "low", threshold: 35, required: false }, { type: "again", spell: "Ice Bolt" },
    ])).toEqual([
      { type: "when", value: 0, state: "slowed", required: true }, { type: "when", value: 0, state: "low", threshold: 35 }, { type: "again", value: 0, spell: "Ice Bolt" },
    ]);
  });
});

describe("adding to the list", () => {
  test("a type is there once, and one of the two that share a timer", () => {
    expect(freeTypes(types, [{ type: "damage_over_time" }, { type: "when" }]).map((t) => t.type)).toEqual(["change", "again"]);
    expect(freeTypes(types, [{ type: "damage_over_time" }], 0).map((t) => t.type)).toContain("heal_over_time");
  });

  test("a repeatable type is offered until every choice is taken, each new one with the next", () => {
    const first = blankEntry(change), second = blankEntry(change, [first]);
    expect([first.stat, second.stat]).toEqual(["speed", "armor"]);
    expect(freeTypes(types, [first])).toContain(change);
    expect(freeTypes(types, [first, second])).not.toContain(change);
    expect(openOptions(change, change.fields[0], [first]).map((o) => o.value)).toEqual(["armor"]);
  });

  test("a repeatable type goes by whichever field the server names", () => {
    const bySpell: EffectTypeRule = { ...again, repeatable: "spell" };
    expect(freeTypes([bySpell], [{ type: "again", spell: "Ice Bolt" }])).toEqual([bySpell]);
    expect(entryErrors([bySpell], [{ type: "again", spell: "Ice Bolt" }, { type: "again", spell: "ice bolt" }], checks)["effects.1.spell"]).toContain("the same Spell");
  });

  test("an effect changed to another type keeps only its particles", () => {
    expect(blankEntry(types[1], [], { type: "damage_over_time", value: 9, target_particles: "Smoke" }))
      .toEqual({ type: "heal_over_time", value: 5, stackable: false, max_stacks: 5, target_particles: "Smoke" });
  });
});

describe("the checks before saving", () => {
  const errors = (...entries: Array<Record<string, unknown>>) => entryErrors(types, entries, checks);

  test("nothing is wrong with a good list", () => {
    expect(errors({ type: "change", stat: "speed", value: -50 }, { type: "change", stat: "armor", value: 10 }, { type: "when", state: "slowed" }, { type: "again", spell: "Ice Bolt" })).toEqual({});
  });

  test("each problem is under its field", () => {
    expect(Object.keys(errors({ type: "when" }, { type: "again", spell: "Gone" }, { type: "change", stat: "speed", value: 900 }, { type: "change", stat: "speed", value: 1 }, { type: "none" })))
      .toEqual(["effects.0.state", "effects.1.spell", "effects.2.value", "effects.3.stat", "effects.4.type"]);
  });

  test("a hidden field is not checked", () => {
    expect(errors({ type: "when", state: "slowed", threshold: 0 })).toEqual({});
    expect(errors({ type: "when", state: "low", threshold: 0 })["effects.0.threshold"]).toBe("Below % must be between 1 and 99.");
  });

  test("the rules from before still hold", () => {
    expect(errors({ type: "damage_over_time", value: 5 }, { type: "heal_over_time", value: 5 })["effects.1.type"]).toContain("share one timer");
    expect(errors({ type: "when", state: "low", threshold: 5 }, { type: "when", state: "slowed" })["effects.1.type"]).toBe("Only one When effect per spell: a second one replaces the first.");
    expect(errors({ type: "damage_over_time", value: 5, target_particles: "Smoke,Fog" })["effects.0.target_particles"]).toBe('Particle "Fog" does not exist.');
    expect(entryErrors(types, [{ type: "when", state: "slowed" }, { type: "again", spell: "Ice Bolt" }], { ...checks, max: 1 }).effects).toBe("A spell can have at most 1 effects.");
  });
});

test("what may be left out is not sent, and is no mistake", () => {
  const splash: EffectTypeRule = {
    type: "splash", label: "Splash", summary: "", fields: [
      { key: "count", label: "How many", hint: "", min: 0, max: 50, optional: true },
      { key: "delay", label: "After", hint: "", min: 0, max: 50 },
      { key: "who", label: "Who", hint: "", kind: "choice", options: [{ value: "", label: "Everyone" }, { value: "one", label: "One" }] },
    ],
  };
  expect(cleanEntry(splash, { type: "splash" })).toEqual({ type: "splash", value: 0, delay: 0 });
  expect(cleanEntry(splash, { type: "splash", count: 2, delay: 1, who: "one" })).toEqual({ type: "splash", value: 0, count: 2, delay: 1, who: "one" });
  expect(entryErrors([splash], [{ type: "splash" }], checks)).toEqual({});
  expect(Object.keys(entryErrors([splash], [{ type: "splash", count: 99 }], checks))).toEqual(["effects.0.count"]);
});

test("an entry is named by its type, and by its choice where there can be several", () => {
  expect(entryName(types, { type: "change", stat: "armor" })).toBe("Change (Armor)");
  expect(entryName(types, { type: "when", state: "low" })).toBe("When");
  expect(entryName(types, { type: "gone" })).toBe("gone");
});

test("a unit in a label is written in the field", () => {
  expect([unitOf("Duration (seconds)"), unitOf("Slow %"), unitOf("Most stacks")]).toEqual([{ label: "Duration", unit: "seconds" }, { label: "Slow", unit: "%" }, { label: "Most stacks" }]);
});

describe("what a spell calls, and what there can be several of", () => {
  const calls: EffectTypeRule = {
    type: "minion", label: "Calls", summary: "", fields: [
      { key: "creature", label: "Creature", hint: "", kind: "creature" }, { key: "cast", label: "Also by", hint: "", kind: "spell", optional: true },
    ],
  };
  const moment: EffectTypeRule = {
    type: "moment", label: "Moment", summary: "", repeatable: "when", repeatableBy: "stat", fields: [
      { key: "when", label: "When", hint: "", kind: "choice", options: [{ value: "held", label: "Held" }] },
      { key: "stat", label: "Stat", hint: "", kind: "choice", options: [{ value: "taken", label: "Taken" }, { value: "dealt", label: "Dealt" }] },
    ],
  };
  const wrong = (entries: Array<Record<string, unknown>>) => entryErrors([calls, moment], entries, { ...checks, creatures: ["Drowned Miller"] });

  test("a creature has to be one there is, in any case", () => {
    expect(wrong([{ type: "minion", creature: "drowned miller" }])).toEqual({});
    expect(wrong([{ type: "minion", creature: "" }])).toEqual({ "effects.0.creature": "Pick a creature." });
    expect(wrong([{ type: "minion", creature: "Wolf" }])).toEqual({ "effects.0.creature": "Wolf is not a creature (any more)." });
  });

  test("a spell that may be left out is not asked for, and not sent when it is empty", () => {
    expect(wrong([{ type: "minion", creature: "Drowned Miller", cast: "" }])).toEqual({});
    expect(cleanEntry(calls, { type: "minion", creature: "Drowned Miller", cast: "" })).toEqual({ type: "minion", value: 0, creature: "Drowned Miller" });
  });

  test("two of the same moment are allowed for two stats, not for one", () => {
    expect(wrong([{ type: "moment", when: "held", stat: "taken" }, { type: "moment", when: "held", stat: "dealt" }])).toEqual({});
    expect(Object.keys(wrong([{ type: "moment", when: "held", stat: "taken" }, { type: "moment", when: "held", stat: "taken" }]))).toEqual(["effects.1.when"]);
    expect(openOptions(moment, moment.fields[0], [{ type: "moment", when: "held", stat: "taken" }])).toHaveLength(1);
  });
});

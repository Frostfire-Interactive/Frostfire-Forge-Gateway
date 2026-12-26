import { describe, expect, test } from "bun:test";
import {
  allowedPicks, columnsOf, gateLeft, headingsOf, isOpen, linesOf, rankLine, samePicks, shapeOf, spent, takesBack, tooltipLines, withoutPoint, withPoint, wordsAt, type TalentNodeView, type TalentPicks,
} from "../webserver/public/js/core/talentrules.ts";
import {
  autoText, blankOption, blankSubclass, blankTalent, canonicalTree, freePlace, gateRowNear, joinTalents, knowsTalents, moveTo, removeTalent, subclassErrors, subclassNote, subclassPacket, subclassTabOf, talentErrors, unjoinTalents, writeText, type TalentTree,
} from "../webserver/public/js/core/classeditorrules.ts";
import type { EffectTypeRule } from "../webserver/public/js/core/effectrules.ts";

const option = (name: string, over: object = {}) => ({ name, text: "", icon: null, spell: null, ...over });
const node = (id: string, row: number, column: number, over: object = {}): TalentNodeView => ({ id, row, column, ranks: 1, needs: [], options: [option(id)], ...over });
const tree = {
  gates: [{ row: 3, points: 3 }],
  nodes: [
    node("a", 1, 3, { ranks: 2, options: [option("A", { text: "Deals {4}% more, up to {2.5} times." })] }),
    node("b", 2, 2, { needs: ["a"], options: [option("B", { spell: { name: "Nova", level: 12, description: "Bursts." } })] }),
    node("c", 2, 4, { needs: ["a"], options: [option("C1"), option("C2")] }),
    node("d", 3, 3, { needs: ["b", "c"] }),
  ],
};
const at = (id: string) => tree.nodes.find((n) => n.id === id)!;

describe("a talent tree in the window", () => {
  test("a click adds a point where the tree is open and points are left", () => {
    let picks: TalentPicks = {};
    expect(withPoint(tree, picks, "b", 0, 5)).toBe(picks);
    picks = withPoint(tree, picks, "a", 0, 5);
    expect(isOpen(tree, picks, at("b"))).toBe(false);
    picks = withPoint(tree, picks, "a", 0, 5);
    expect(withPoint(tree, picks, "a", 0, 5)).toBe(picks);
    expect(withPoint(tree, picks, "b", 0, 2)).toBe(picks);
    picks = withPoint(tree, picks, "c", 1, 5);
    expect([picks, spent(picks), gateLeft(tree, picks, tree.gates[0])]).toEqual([{ a: [2, 0], c: [1, 1] }, 3, 0]);
    expect(withPoint(tree, picks, "d", 0, 5).d).toEqual([1, 0]);
  });

  test("the other half of a pick between two takes its place, without a point", () => {
    const picks: TalentPicks = { a: [2, 0], c: [1, 1] };
    expect(withPoint(tree, picks, "c", 0, 3)).toEqual({ a: [2, 0], c: [1, 0] });
  });

  test("taking a point back takes what hung on it too", () => {
    const picks: TalentPicks = { a: [2, 0], b: [1, 0], d: [1, 0] };
    expect(withoutPoint(tree, picks, "d")).toEqual({ a: [2, 0], b: [1, 0] });
    expect(withoutPoint(tree, picks, "b")).toEqual({ a: [2, 0] });
    expect(withoutPoint(tree, picks, "a")).toEqual({ a: [1, 0] });
    expect(withoutPoint(tree, picks, "c")).toBe(picks);
  });

  test("a build is cut to what the tree allows, and told apart from another", () => {
    expect(allowedPicks(tree, { d: [1, 0], a: [5, 0], b: [1, 7], x: [1, 0] }, 9)).toEqual({ a: [2, 0], b: [1, 0], d: [1, 0] });
    expect([samePicks({ a: [1, 0] }, { a: [1, 0] }), samePicks({ a: [1, 0] }, {})]).toEqual([true, false]);
    expect([takesBack({ a: [1, 0] }, { a: [2, 0] }), takesBack({ a: [1, 0] }, {})]).toEqual([false, true]);
  });

  test("shapes, columns and lines", () => {
    expect(tree.nodes.map(shapeOf)).toEqual(["passive", "spell", "choice", "passive"]);
    expect([columnsOf(tree), columnsOf({ gates: [], nodes: [] })]).toEqual([{ first: 2, count: 3 }, { first: 1, count: 1 }]);
    expect(linesOf(tree).map(({ from, to }) => from.id + to.id)).toEqual(["ab", "ac", "bd", "cd"]);
  });

  test("headings tell the class's talents from the subclass's own", () => {
    const side = (over: object = {}) => [node("s0", 2, 1, over), node("s1", 2, 9)];
    const of = (id: number, nodes: TalentNodeView[]) => ({ id, name: `T${id}`, gates: [], picks: {}, nodes });
    const fire = of(1, [...side(), node("p0", 1, 3, { options: [option("Heat")] }), node("p1", 2, 5, { options: [option("Ash")] })]);
    const frost = of(2, [...side(), node("p0", 1, 3, { options: [option("Cold")] })]);
    expect(headingsOf([fire, frost], fire)).toEqual([
      { shared: true, from: 1, to: 1, row: 2 }, { shared: false, from: 3, to: 5, row: 1 }, { shared: true, from: 9, to: 9, row: 2 },
    ]);
    expect(headingsOf([fire], fire)).toEqual([]);
    expect(headingsOf([fire, of(3, [node("p0", 1, 3)])], fire)).toEqual([]);
    const mixed = of(4, [...side(), node("p0", 1, 1, { options: [option("Own")] })]);
    expect(headingsOf([mixed, frost], mixed)).toEqual([]);
  });

  test("what a talent says at each rank, and what opens it", () => {
    expect(wordsAt("{4}% and {2.5} but 7", 3)).toBe("12% and 7.5 but 7");
    expect(tooltipLines(at("a"), 0, 0)).toBe("Deals 4% more, up to 2.5 times.");
    expect(tooltipLines(at("a"), 0, 1)).toContain("Next rank: Deals 8% more");
    expect(tooltipLines(at("a"), 0, 2)).not.toContain("Next rank");
    expect(tooltipLines(at("b"), 0, 0)).toBe("Bursts.");
    expect(rankLine(tree, {}, at("a"), 0)).toBe("Rank 0 of 2");
    expect(rankLine(tree, {}, at("b"), 0)).toBe("Teaches a spell (level 12) \u00b7 Needs a finished talent that leads to it");
    expect(rankLine(tree, {}, at("d"), 0)).toBe("Needs 3 points spent above its line");
    // under two closed lines, it is the lower one that counts
    expect(rankLine({ ...tree, gates: [{ row: 1, points: 1 }, ...tree.gates] }, {}, at("d"), 0)).toBe("Needs 3 points spent above its line");
    expect(rankLine(tree, { a: [2, 0], c: [1, 1] }, at("c"), 0)).toBe("Not picked");
  });
});

describe("a talent tree in the class editor", () => {
  const talentTypes: EffectTypeRule[] = [{ type: "power", label: "Power", summary: "", repeatable: "spell", fields: [
    { key: "spell", kind: "spell", label: "Spell", hint: "", initial: "" }, { key: "value", label: "Stronger %", hint: "", min: 1, max: 100, initial: 5 },
  ] }];
  const talentLimits = { rows: 3, columns: 3, ranks: 5, options: 2, gates: 2, rules: 3, spells: 3, name: 20, text: 100 };
  const data = { nameMax: 45, descriptionMax: 500, spellsMax: 3, levelMax: 50, spells: [{ name: "Bolt" }], subclasses: [], talentTypes, talentLimits, icons: [] };
  const small = (): TalentTree => {
    const made: TalentTree = { gates: [], nodes: [] };
    made.nodes.push(blankTalent(made, 1, 2));
    made.nodes.push(blankTalent(made, 2, 2));
    return made;
  };

  test("is there only when the server knows talents", () => {
    expect([knowsTalents(data), knowsTalents({})]).toEqual([true, false]);
    expect(subclassTabOf("talents.nodes.0.ranks")).toBe("talents");
    expect(subclassNote({ ...blankSubclass(1), talents: small() })).toBe("no spells \u00b7 2 talents");
  });

  test("lines lead down, and go with what they joined", () => {
    const made = small(), [a, b] = made.nodes;
    expect([joinTalents(b, a), b.needs, a.needs, joinTalents(a, b)]).toEqual([true, ["t1"], [], false]);
    unjoinTalents(made, "t1", "t2");
    expect(b.needs).toEqual([]);
    joinTalents(a, b);
    moveTo(made, a, 2, 1);
    expect([b.needs, joinTalents(a, b)]).toEqual([[], false]);
    moveTo(made, a, 1, 1);
    joinTalents(a, b);
    removeTalent(made, "t1");
    expect(made.nodes.map((n) => [n.id, n.needs])).toEqual([["t2", []]]);
    expect(blankTalent(made, 1, 1).id).toBe("t3");
  });

  test("the text follows the effects until someone writes their own", () => {
    const types: EffectTypeRule[] = [...talentTypes, { type: "stat", label: "Stat", summary: "", repeatable: "stat", fields: [{ key: "stat", kind: "choice", label: "Stat", hint: "", options: [{ value: "health", label: "Most health" }, { value: "cc", label: "Critical chance (points)" }] }] }, { type: "leech", label: "Leech", summary: "Heals.", fields: [] }];
    const o = blankOption("A");
    writeText(o, types, () => o.rules.push({ type: "spell_power", spell: "frost_bolt", value: 3 }, { type: "stat", stat: "health", value: -2.5 }));
    expect(o.text).toBe("Increases the damage and healing of Frost Bolt by {3}%. Lowers health by {2.5}%.");
    writeText(o, types, () => { o.rules = [{ type: "stat", stat: "cc", value: 1 }, { type: "leech", value: 1 }]; });
    expect(o.text).toBe("Raises critical chance by {1}%. Heals.");
    writeText(o, types, () => { o.rules = ["spell_cooldown", "spell_cast", "spell_duration", "spell_range", "spell_cost"].map((type) => ({ type, spell: "frost_bolt", value: 20 })); });
    expect(o.text).toBe("Reduces the cooldown of Frost Bolt by {20}%. Reduces the cast time of Frost Bolt by {20}%. Increases the duration of Frost Bolt by {20}%. "
      + "Increases the range of Frost Bolt by {20}%. Reduces the cost of Frost Bolt by {20}%.");
    o.text = "My own.";
    writeText(o, types, () => { o.rules = []; });
    expect([o.text, autoText([], types)]).toEqual(["My own.", ""]);
  });

  test("a gate goes to the nearest free row, and a tree is the same in any order", () => {
    const made = small();
    made.gates = [{ row: 5, points: 8 }];
    expect([gateRowNear(made, 5, 12), gateRowNear(made, 1, 12), gateRowNear(made, 99, 12), gateRowNear({ gates: [{ row: 2, points: 1 }], nodes: [] }, 2, 2)]).toEqual([4, 2, 12, null]);
    expect(canonicalTree({ ...made, nodes: [...made.nodes].reverse() })).toBe(canonicalTree(made));
    expect(canonicalTree(small())).not.toBe(canonicalTree(made));
  });

  test("a copy goes to the nearest free place", () => {
    const made = small();
    expect(freePlace(made, made.nodes[0], talentLimits)).toEqual({ row: 1, column: 1 });
    expect(freePlace({ gates: [], nodes: [made.nodes[0]] }, made.nodes[0], { ...talentLimits, rows: 1, columns: 2 })).toEqual({ row: 1, column: 1 });
    expect(freePlace({ gates: [], nodes: [made.nodes[0]] }, { ...made.nodes[0], column: 1 }, { ...talentLimits, rows: 1, columns: 0 })).toBeNull();
  });

  test("says what is wrong by field, and sends it tidied", () => {
    const made = small();
    made.gates = [{ row: 9, points: 0 }];
    made.nodes[1].ranks = 9;
    made.nodes[1].options[0] = { name: " ", text: "", icon: null, rules: [{ type: "power", spell: "Gone", value: 5 }], spells: [{ spell: "", level: 0 }] };
    const s = { ...blankSubclass(1), talents: made };
    expect(Object.keys(subclassErrors(s, data)).sort()).toEqual([
      "talents.gates.0.points", "talents.gates.0.row", "talents.nodes.1.options.0.name", "talents.nodes.1.options.0.rules.0.spell",
      "talents.nodes.1.options.0.spells.0", "talents.nodes.1.options.0.spells.0.level", "talents.nodes.1.ranks",
    ]);
    expect(talentErrors(undefined, data)).toEqual({});
    const good = small();
    good.nodes[0].options[0] = { name: " Edge ", text: "", icon: "", rules: [{ type: "power", spell: "Bolt", value: "5", old: 1 }], spells: [{ spell: "Bolt", level: 3 }] };
    expect(subclassPacket({ ...s, talents: good }, [], talentTypes)).toMatchObject({ talents: { nodes: [{ options: [{ name: "Edge", icon: null, rules: [{ type: "power", spell: "Bolt", value: 5 }], spells: [{ spell: "Bolt", level: 3 }] }] }, {}] } });
    expect(subclassPacket(s, [])).not.toHaveProperty("talents");
  });
});

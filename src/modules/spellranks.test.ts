import { expect, test } from "bun:test";
import { withoutRanks } from "./spellranks.ts";

const rows = [{ name: "bolt" }, { name: "bolt_ii", replaces: "bolt" }, { name: "bolt_iii", replaces: "Bolt_II" }, { name: "ward", replaces: null }, { name: "lost_ii", replaces: "lost" }];

test("a class shows each spell once, at the level it is first learned", () => {
  expect(withoutRanks([{ spell: "bolt", level: 1 }, { spell: "ward", level: 4 }, { spell: "bolt_ii", level: 10 }, { spell: "bolt_iii", level: 20 }], rows)).toEqual([
    { spell: "bolt", level: 1 }, { spell: "ward", level: 4 },
  ]);
  expect(withoutRanks([{ spell: "bolt_iii", level: 20 }], rows)).toEqual([{ spell: "bolt", level: 20 }]);
});

test("without ranks, or when the rank before is gone, nothing changes", () => {
  const spells = [{ spell: "lost_ii", level: 2 }, { spell: "unknown", level: 3 }];
  expect(withoutRanks(spells, rows)).toEqual(spells);
});

import { describe, expect, test } from "bun:test";
import { clockText } from "../webserver/public/js/core/clocktext";
import { boardFor, bossText, groupLine, levelText, offeredIn, personLine, sizeOf, type Board } from "../webserver/public/js/core/finderrules";

const who = (name: string, role: any, spec: string | null = null) => ({ name, role, level: 50, className: "Mage", spec, head: null });

describe("the group finder's window", () => {
  test("a time is minutes and seconds", () => {
    expect(clockText(247_000)).toBe("4:07");
    expect(clockText(-5)).toBe("0:00");
  });

  test("a page has the dungeons of its difficulty, with their own levels or the one level of the difficulty", () => {
    const mode = (name: string, level: number | null, locked: string | null = null) => ({ mode: name, locked, level, gear: "none" });
    const one = (id: number, levels: [number, number], modes: any[]): any => ({ id, name: `${id}`, levels, modes });
    const dungeons = [one(1, [7, 9], [mode("normal", null), mode("heroic", 50, "Requires level 50")]), one(2, [3, 3], [mode("normal", null)])];
    expect(levelText(null)).toBe("");
    expect(offeredIn(dungeons, "normal").map(({ level }) => level)).toEqual(["7 to 9", "3"]);
    expect(offeredIn(dungeons, "heroic").map(({ one, level, locked }) => [one.id, level, locked])).toEqual([[1, "50", "Requires level 50"]]);
  });

  test("the list of a dungeon has only what is listed for it at that difficulty", () => {
    const listed = (id: string, dungeonId: number, mode: string): any => ({ id, dungeonId, mode, own: false, ...who(id, "tank") });
    const board: Board = { mine: null, groups: [listed("a", 1, "heroic"), listed("b", 2, "heroic")], players: [listed("c", 1, "normal"), listed("d", 1, "heroic")], asks: [] };
    const { groups, players } = boardFor(board, 1, "heroic");
    expect([...groups, ...players].map((each) => each.id)).toEqual(["a", "d"]);
  });

  test("a boss is told by its level and kind, and each ability by its name and what it does", () => {
    const boss = { name: "Grim", subname: "The Old", level: 9, type: "undead", head: null, abilities: ["bone_rend", "howl"] };
    expect(bossText(boss, { bone_rend: "Bleeds.", howl: "" })).toBe("Level 9 undead\n\nBone rend: Bleeds.\nHowl");
    expect(bossText({ ...boss, abilities: [] }, {})).toBe("Level 9 undead");
  });

  test("a player is told by level, class and role, and a group by how many it has of each role", () => {
    expect(personLine(who("a", "healer", "Shadow"))).toBe("Level 50 Shadow Mage, Healer");
    expect(personLine(who("a", "damage"))).toBe("Level 50 Mage, Damage");
    expect(groupLine({ members: 3, size: 5, roles: { tank: 1, healer: 0, damage: 2 } } as any)).toBe("1 tank, 2 damage");
    expect(sizeOf({ tank: 2, healer: 4, damage: 14 })).toBe(20);
  });
});

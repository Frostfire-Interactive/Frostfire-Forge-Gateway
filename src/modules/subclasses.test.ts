import { describe, expect, test } from "bun:test";
import {
  frameLine, fullLine, hasWindow, opensByItself, pickOf, rolesByName, sheetLine, type SubclassInfo,
} from "../webserver/public/js/core/subclasses.ts";

const option = (id: number, name: string, role: string) => ({ id, name, role, description: "" });
const info = (over: Partial<SubclassInfo> = {}): SubclassInfo => ({
  className: "Baker", unlockLevel: 10, unlocked: true, current: null, prompt: false, activateSeconds: 10, changeCost: 0,
  options: [option(1, "Bread", "Tank"), option(2, "Cake", "Healer")], ...over,
});

describe("the specialization window", () => {
  test("opens by itself when the server starts to ask, not again when it repeats it", () => {
    expect(opensByItself(null, info({ prompt: true }))).toBe(true);
    expect(opensByItself(info({ unlocked: false }), info({ prompt: true }))).toBe(true);
    expect(opensByItself(info({ prompt: true }), info({ prompt: true }))).toBe(false);
    expect(opensByItself(null, info())).toBe(false);
    expect(opensByItself(info({ prompt: true }), null)).toBe(false);
  });

  test("there is none until the level that unlocks it, or for a class without subclasses", () => {
    expect([hasWindow(info()), hasWindow(info({ unlocked: false })), hasWindow(null)]).toEqual([true, false, false]);
  });

  test("a first one and a change are told apart", () => {
    expect(pickOf(info(), 1)).toBe("choose");
    expect(pickOf(info({ current: 2 }), 1)).toBe("change");
    expect(pickOf(info({ current: 2 }), 2)).toBe("current");
    // its subclass was deleted: it has none, and the choice is a first one again
    expect(pickOf(info({ current: 7 }), 1)).toBe("choose");
  });
});

test("the party's roles are found whatever the case of the name", () => {
  const roles = rolesByName({ Ann: { className: "Baker", subclass: "Cake", role: "Healer" }, bo: { className: "Smith", subclass: null, role: null } });
  expect([frameLine(roles.get("ann")), fullLine(roles.get("ann"))]).toEqual(["Cake, Healer", "Baker, Cake, Healer"]);
  expect([frameLine(roles.get("bo")), fullLine(roles.get("bo"))]).toEqual(["Smith", "Smith"]);
  expect(frameLine(roles.get("cy"))).toBe("");
  expect(rolesByName(null).size).toBe(0);
});

test("the character window shows the player's own from their packet, and anyone else's from the party", () => {
  const role = { className: "Smith", subclass: "Sword", role: "Tank" };
  expect(sheetLine(true, info({ current: 2 }), role)).toBe("Cake Baker");
  expect(sheetLine(true, info(), undefined)).toBe("Baker");
  expect(sheetLine(true, null, role)).toBe("Sword Smith");
  expect(sheetLine(false, info({ current: 2 }), role)).toBe("Sword Smith");
  expect(sheetLine(false, info(), undefined)).toBe("");
});

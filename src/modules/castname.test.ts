import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { castName } from "../webserver/public/js/core/castname.ts";

// What a cast bar says is cast: a spell by its id, or a recipe by its name.

describe("the name on a cast bar", () => {
  test("a spell's id is written as words", () => {
    expect(castName("frost_bolt")).toBe("Frost Bolt");
    expect(castName("heal")).toBe("Heal");
  });

  test("a recipe's name is kept as it was written", () => {
    expect(castName("Test Gloves")).toBe("Test Gloves");
    expect(castName("Ring of the Deep")).toBe("Ring of the Deep");
  });

  test("the cast bar uses it, and reads the name before it is lowered", () => {
    const ui = readFileSync(join(import.meta.dir, "../webserver/public/js/core/ui.ts"), "utf8");
    expect(ui).toContain("const shownName = castName(spell);");
    expect(ui.match(/shownName/g)?.length).toBe(3);
  });
});

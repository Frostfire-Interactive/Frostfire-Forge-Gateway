import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hasName, nameKey, sameName } from "../webserver/public/js/core/names";

describe("player names are compared in lowercase", () => {
  test("the same player in any case, never an empty name", () => {
    expect(nameKey("Developer")).toBe("developer");
    expect(sameName("Developer", "developer")).toBe(true);
    expect(sameName("Developer", "Guest")).toBe(false);
    expect(sameName("", "")).toBe(false);
    expect(sameName(undefined, null)).toBe(false);
  });

  test("a list of names (party, friends, guild) holds a name in any case", () => {
    expect(hasName(["developer", "guest"], "Developer")).toBe(true);
    expect(hasName(["developer"], "Stranger")).toBe(false);
    expect(hasName(null, "developer")).toBe(false);
  });

  test("the client compares player names through the helpers, never a case-sensitive === or includes", () => {
    const core = join(import.meta.dir, "../webserver/public/js/core");
    const checks: Array<[string, RegExp]> = [
      ["actions.ts", /\?\.(friends|guild|party)\?\.includes\(/],
      ["minimap.ts", /\.(guild|party)\?\.includes\(/],
      ["player.ts", /\.(friends|party)\??\.includes\(/],
      ["controlpanelbridge.ts", /\.username === |=== this\.data!\.viewer\.username/],
      ["playereditorbridge.ts", /\.username === |=== s\.username/],
      ["partytarget.ts", /dataset\.username === |=== far\.username/],
      ["socket.ts", /p\.username === (player|data)\.username/],
    ];
    for (const [file, bad] of checks) expect(readFileSync(join(core, file), "utf8")).not.toMatch(bad);
  });
});

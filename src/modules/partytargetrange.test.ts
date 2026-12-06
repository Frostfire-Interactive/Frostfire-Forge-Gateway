import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { getFarPartyTarget, inPartyOf, partyAbsorb, selectedPlayerOf, setFarPartyTarget, setFarPartyTargetAnim, setPartyTarget, updateFarPartyTargetStats } from "../webserver/public/js/core/partytarget";

describe("a party member stays targetable at any distance", () => {
  test("a member of the player's party, in any case", () => {
    const self = { username: "ann", party: ["Ann", "Bob"] };
    expect(inPartyOf(self, "bob")).toBe(true);
    expect(inPartyOf(self, "BOB")).toBe(true);
  });

  test("anyone else, or no party, is not", () => {
    expect(inPartyOf({ party: ["ann", "bob"] }, "cat")).toBe(false);
    expect(inPartyOf({ party: null }, "bob")).toBe(false);
    expect(inPartyOf({}, "bob")).toBe(false);
    expect(inPartyOf({ party: ["ann"] }, undefined)).toBe(false);
  });

  test("the party frame's stats and every other party check match names in any case (the list is lowercased)", () => {
    const { readFileSync } = require("node:fs") as typeof import("node:fs");
    const { join } = require("node:path") as typeof import("node:path");
    expect(inPartyOf({ party: ["developer", "guest"] }, "Developer")).toBe(true);
    for (const file of ["socket.ts", "minimap.ts", "player.ts", "actions.ts"]) {
      const source = readFileSync(join(import.meta.dir, "../webserver/public/js/core", file), "utf8");
      expect(source).not.toMatch(/\.party\??\.includes\(/);
    }
  });
});

describe("the server's player selection", () => {
  test("a selection names the player picked", () => {
    expect(selectedPlayerOf({ id: "p2", username: "bob", stats: {} })).toBe("p2");
  });

  test("a clear (the selector's own id with data null) selects no one", () => {
    expect(selectedPlayerOf({ id: "me", data: null })).toBeNull();
    expect(selectedPlayerOf(null)).toBeNull();
    expect(selectedPlayerOf({})).toBeNull();
  });
});

describe("a party member targeted who is not loaded nearby", () => {
  // The party frames' highlight reads the page: no frames here, whatever another test left as `document`.
  const g = globalThis as any;
  let was: unknown;
  beforeEach(() => { was = g.document; g.document = { querySelectorAll: () => [] }; });
  afterEach(() => { setPartyTarget(null); g.document = was; });

  test("is shown while they are the party target, with their stats kept up to date", () => {
    setPartyTarget("ann");
    setFarPartyTarget({ id: "a", username: "Ann", stats: { health: 50, total_max_health: 100 } });
    expect(getFarPartyTarget()?.id).toBe("a");
    updateFarPartyTargetStats("ANN", 70, 100, 20, 40);
    expect(getFarPartyTarget()?.stats).toMatchObject({ health: 70, total_max_health: 100, stamina: 20, total_max_stamina: 40 });
    // a barrier on them reaches the far frame too, and its end clears it
    updateFarPartyTargetStats("ann", 70, 100, 20, 40, 25);
    expect(getFarPartyTarget()?.stats.absorbtion).toBe(25);
    updateFarPartyTargetStats("ann", 70, 100, 20, 40, 0);
    expect(getFarPartyTarget()?.stats.absorbtion).toBe(0);
  });

  test("a party frame's barrier: the packet's, else the loaded member's, else none", () => {
    // out of view: only the packet knows it
    expect(partyAbsorb(30, undefined)).toBe(30);
    // a barrier that ended is 0 in the packet, whatever the loaded member still says
    expect(partyAbsorb(0, 30)).toBe(0);
    // a packet without the field: the loaded member's
    expect(partyAbsorb(undefined, 12)).toBe(12);
    expect(partyAbsorb(undefined, undefined)).toBe(0);
    expect(partyAbsorb(-5, undefined)).toBe(0);
  });

  test("every party stats update hands the frame the barrier the packet carried", () => {
    const { readFileSync } = require("node:fs") as typeof import("node:fs");
    const { join } = require("node:path") as typeof import("node:path");
    const socket = readFileSync(join(import.meta.dir, "../webserver/public/js/core/socket.ts"), "utf8");
    const calls = socket.split("updatePartyMemberStats(").slice(1).map((rest) => rest.slice(0, rest.indexOf(");")));
    expect(calls.length).toBe(4);
    for (const call of calls) expect(call).toContain("absorbtion");
  });

  test("goes when the party target changes or is cleared", () => {
    setPartyTarget("ann");
    setFarPartyTarget({ id: "a", username: "ann", stats: {} });
    setPartyTarget("bob");
    expect(getFarPartyTarget()).toBeNull();
    setPartyTarget(null);
    expect(getFarPartyTarget()).toBeNull();
  });

  test("gets the portrait's animation built for them, not one built for an earlier target", () => {
    const anim = { layers: {} };
    setPartyTarget("ann");
    setFarPartyTarget({ id: "a", username: "ann", stats: {} });
    setFarPartyTargetAnim("b", { layers: { other: true } });
    expect((getFarPartyTarget() as any)?.layeredAnimation).toBeUndefined();
    setFarPartyTargetAnim("a", anim);
    expect((getFarPartyTarget() as any)?.layeredAnimation).toBe(anim);
  });
});

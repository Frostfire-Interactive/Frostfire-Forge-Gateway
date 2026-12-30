// Right-clicking an NPC in the world: which one is under the cursor, and who is offered to edit it.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { editableNpcAt, npcAt, npcOver } from "../webserver/public/js/core/npcpick.ts";

const core = (file: string) => readFileSync(join(import.meta.dir, "../webserver/public/js/core", file), "utf8").replace(/\r\n/g, "\n");
const npc = (id: number | null, x: number, y: number, over: Record<string, any> = {}) => ({ id, position: { x, y }, hidden: false, sound_npc: false, ...over });

describe("the NPC under the cursor", () => {
  test("is the one whose body the cursor is on, and none on empty ground", () => {
    const npcs = [npc(1, 100, 100), npc(2, 130, 100)];
    expect(editableNpcAt(npcs, 100, 100, false)?.id).toBe(1);
    // also inside the first one's box, which is wider than its body
    expect(editableNpcAt(npcs, 128, 100, false)?.id).toBe(2);
    expect(editableNpcAt(npcs, 400, 400, false)).toBeNull();
  });

  test("is talked to when it is drawn, the map file's too, and the one the cursor is on where two are", () => {
    const npcs = [npc(3, 100, 100, { hidden: true }), npc(4, 100, 100, { sound_npc: true }), npc(-12, 100, 100), npc(2, 130, 100)];
    expect(npcAt(npcs, 100, 100)?.id).toBe(-12);
    expect(npcAt(npcs, 128, 100)?.id).toBe(2);
    expect(npcAt(npcs, 170, 100)).toBeNull();
    expect(npcAt(npcs, 170, 100, 24)?.id).toBe(2);
    expect(npcAt(npcs.slice(0, 2), 100, 100)).toBeNull();
  });

  test("is never one that cannot be edited: one of the map file's, or one not saved yet", () => {
    expect(editableNpcAt([npc(-12, 100, 100)], 100, 100, true)).toBeNull();
    expect(editableNpcAt([npc(null, 100, 100)], 100, 100, true)).toBeNull();
  });

  test("is one that is not drawn only while the editor is open, which marks it", () => {
    for (const unseen of [npc(3, 100, 100, { hidden: true }), npc(4, 100, 100, { sound_npc: true })]) {
      expect(editableNpcAt([unseen], 100, 100, false)).toBeNull();
      expect(editableNpcAt([unseen], 100, 100, true)?.id).toBe(unseen.id);
    }
  });
});

describe("an NPC and a player under the same cursor", () => {
  const player = (id: string, x: number, y: number) => ({ id, position: { x, y } });

  test("your own character never covers the NPC you stand at", () => {
    expect(npcOver(npc(1, 100, 100), player("me", 100, 110), "me", 100, 100)).toBe(true);
  });

  test("of another player, the one the cursor is on is meant, and of two the one in front", () => {
    expect(npcOver(npc(1, 100, 100), player("other", 75, 100), "me", 102, 100)).toBe(true);
    expect(npcOver(npc(1, 100, 100), player("other", 100, 110), "me", 100, 105)).toBe(false);
    expect(npcOver(npc(1, 100, 110), player("other", 100, 100), "me", 100, 105)).toBe(true);
  });
});

describe("the menu", () => {
  test("is for those the server lets open the NPC editor, and opens it on that NPC", () => {
    expect(core("events.ts")).toContain('canOpenStaffTool("npc_editor") ? editableNpcAt(');
    const actions = core("actions.ts");
    expect(actions).toContain('"Edit NPC"');
    expect(actions).toContain("default.open(id)");
  });
});

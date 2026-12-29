import { describe, expect, test } from "bun:test";
import { talkOpensWindow } from "../webserver/public/js/core/npctalk.ts";

const core = (name: string) => Bun.file(`${import.meta.dir}/../webserver/public/js/core/${name}`).text();

describe("talking to an NPC", () => {
  test("a window opens for quests, an inn or a profession, and for nothing else", () => {
    expect(talkOpensWindow({ quests: [{ questId: 1 }] })).toBe(true);
    expect(talkOpensWindow({ quests: [], innkeeper: true })).toBe(true);
    expect(talkOpensWindow({ quests: [], trainer: true })).toBe(true);
    expect(talkOpensWindow({ quests: [], innkeeper: false, trainer: false })).toBe(false);
    expect(talkOpensWindow(null)).toBe(false);
  });

  test("the line over the head is said only once the server's answer opens no window", async () => {
    const quest = await core("quest.ts"), frame = await core("questframe.ts");
    expect(quest).not.toContain("advanceNpcGossip");
    expect(frame.match(/advanceNpcGossip/g)).toHaveLength(1);
    expect(frame).toMatch(/if \(!talkOpensWindow\(data\)\) \{[^}]*advanceNpcGossip/);
  });

  test("a click on an NPC talks to it, as the key and a tap do", async () => {
    expect(await core("events.ts")).toContain("m.interactWithNpc(clickedNpc)");
    expect(await core("quest.ts")).toContain("return interactWithNpc(npc);");
  });
});

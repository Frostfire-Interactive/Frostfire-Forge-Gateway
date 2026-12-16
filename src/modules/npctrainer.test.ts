// What an NPC trains, as the NPC editor has it: the profession, and the highest rank it teaches.
import { describe, expect, test } from "bun:test";
import { trainerFields, trainerPacket, trainerWords } from "../webserver/public/js/core/npctrainer";

const PROFESSIONS = [{ id: 1, name: "Blacksmithing", ranks: ["Apprentice", "Journeyman", "Expert"] }, { id: 2, name: "Fishing", ranks: ["Novice"] }];

describe("the trainer fields", () => {
  test("Up to rank is only there with a profession, and offers its ranks by name", () => {
    expect(trainerFields({ trainer_profession: null }, PROFESSIONS).map((field) => field.label)).toEqual(["Trains"]);
    const [trains, ranks] = trainerFields({ trainer_profession: 1, trainer_ranks: 2 }, PROFESSIONS);
    expect(trains!.options!()).toEqual([{ value: "", label: "Nothing" }, { value: 1, label: "Blacksmithing" }, { value: 2, label: "Fishing" }]);
    expect(ranks!.label).toBe("Up to rank");
    expect(ranks!.options!()).toEqual([{ value: "", label: "Every rank" }, { value: 1, label: "Apprentice" }, { value: 2, label: "Journeyman" }, { value: 3, label: "Expert" }]);
  });

  test("a profession that is gone is still shown", () => {
    expect(trainerFields({ trainer_profession: 9 }, PROFESSIONS)[0]!.options!().at(-1)).toEqual({ value: 9, label: "Gone (9)" });
  });

  test("a save sends both, and no rank without a profession", () => {
    expect(trainerPacket({ trainer_profession: 1, trainer_ranks: "" })).toEqual({ trainer_profession: 1, trainer_ranks: null });
    expect(trainerPacket({ trainer_profession: "1", trainer_ranks: 2 })).toEqual({ trainer_profession: 1, trainer_ranks: 2 });
    expect(trainerPacket({ trainer_profession: "", trainer_ranks: 2 })).toEqual({ trainer_profession: null, trainer_ranks: null });
    expect(trainerPacket(null)).toEqual({ trainer_profession: null, trainer_ranks: null });
  });

  test("are said in words", () => {
    expect(trainerWords({ trainer_profession: 1, trainer_ranks: 2 }, PROFESSIONS)).toBe("A trainer of Blacksmithing, up to Journeyman.");
    expect(trainerWords({ trainer_profession: 1, trainer_ranks: null }, PROFESSIONS)).toBe("A trainer of Blacksmithing, for every rank.");
    expect(trainerWords({ trainer_profession: null }, PROFESSIONS)).toBeNull();
  });
});

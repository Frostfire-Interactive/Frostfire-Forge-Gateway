import type { Field } from "./toolfields.js";

// What an NPC trains (npceditorbridge.ts draws it): a profession, and the highest of its ranks it teaches.

/** A profession as the server names it to the NPC editor, its ranks in order. */
export interface TrainedProfession { id: number; name: string; ranks: string[] }

const idOf = (value: unknown): number | null => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null);

/** The fields of it: "Up to rank" only with a profession. */
export function trainerFields(npc: any, professions: TrainedProfession[]): Field[] {
  const id = idOf(npc?.trainer_profession);
  const profession = professions.find((held) => held.id === id);
  const fields: Field[] = [{
    key: "trainer_profession", label: "Trains", type: "select", rerender: true,
    hint: professions.length ? "Players who talk to this NPC can learn this profession, its ranks and the recipes trainers teach." : "Make a profession in the profession editor first.",
    options: () => [
      { value: "", label: "Nothing" },
      ...professions.map((held) => ({ value: held.id, label: held.name })),
      ...(id !== null && !profession ? [{ value: id, label: `Gone (${id})` }] : []),
    ],
  }];
  if (id !== null) {
    fields.push({
      key: "trainer_ranks", label: "Up to rank", type: "select", rerender: true, hint: "It also teaches the recipes of the skill these ranks reach.",
      options: () => [{ value: "", label: "Every rank" }, ...(profession?.ranks ?? []).map((name, i) => ({ value: i + 1, label: name }))],
    });
  }
  return fields;
}

/** What a save sends of it. */
export function trainerPacket(npc: any): { trainer_profession: number | null; trainer_ranks: number | null } {
  const profession = idOf(npc?.trainer_profession);
  return { trainer_profession: profession, trainer_ranks: profession === null ? null : idOf(npc?.trainer_ranks) };
}

/** It in words, or null when it trains nothing there is. */
export function trainerWords(npc: any, professions: TrainedProfession[]): string | null {
  const { trainer_profession, trainer_ranks } = trainerPacket(npc);
  const profession = professions.find((held) => held.id === trainer_profession);
  if (!profession) return null;
  const last = trainer_ranks === null ? undefined : profession.ranks[trainer_ranks - 1];
  return `A trainer of ${profession.name}, ${last ? `up to ${last}` : "for every rank"}.`;
}

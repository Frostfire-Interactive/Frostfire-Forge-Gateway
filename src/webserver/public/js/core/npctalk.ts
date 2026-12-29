/** Whether what an NPC answers a talk with (NPC_GOSSIP) opens a window: it has quests, an inn or a profession to offer. With none of them the NPC only says its line over its head. */
export const talkOpensWindow = (answer: { quests?: unknown; innkeeper?: unknown; trainer?: unknown } | null | undefined): boolean =>
  (Array.isArray(answer?.quests) && answer.quests.length > 0) || answer?.innkeeper === true || answer?.trainer === true;

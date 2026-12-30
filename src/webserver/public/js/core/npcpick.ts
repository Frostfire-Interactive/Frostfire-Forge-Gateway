import { clicked, PLAYER_FEET } from "./depthorder.js";

// Which NPC a click in the world means (events.ts). No imports but the depth rules, so the tests load it alone.

const spot = ({ x, y }: { x: number; y: number }, own = false) => ({ x, y, feet: y + PLAYER_FEET, own });

/** The NPC under a point of the world, which a click talks to, the front one where several are: never one that is not drawn. `slop`: px around it that count too. */
export function npcAt(npcs: any[], worldX: number, worldY: number, slop = 0): any | null {
  const inReach = npcs.filter((npc) => {
    if (!npc?.position || npc.hidden || npc.sound_npc || npc.away) return false;
    const { x, y } = npc.position;
    return worldX >= x - 16 - slop && worldX <= x + 32 + slop && worldY >= y - 24 - slop && worldY <= y + 48 + slop;
  });
  return clicked(inReach.map((npc) => ({ ...spot(npc.position), npc })), worldX, worldY)?.npc ?? null;
}

/**
 * The NPC under a point of the world that can be edited, the front one where several are. One that is not drawn (hidden,
 * or only heard) is found only while the NPC editor is open, which marks where it stands. The NPCs of the map file have
 * ids below 0 and are edited in the map editor; one not saved yet has none.
 */
export function editableNpcAt(npcs: any[], worldX: number, worldY: number, editing: boolean): any | null {
  const inReach = npcs.filter((npc) => {
    if (!(Number(npc?.id) > 0) || !npc.position) return false;
    // Its path has it on another map.
    if (npc.away) return false;
    if (!editing && (npc.hidden || npc.sound_npc)) return false;
    const { x, y } = npc.position;
    return worldX >= x - 16 && worldX <= x + 32 && worldY >= y - 24 && worldY <= y + 48;
  });
  return clicked(inReach.map((npc) => ({ ...spot(npc.position), npc })), worldX, worldY)?.npc ?? null;
}

/**
 * Whether the NPC is meant where a player is under the cursor too. Your own character never takes the click: you stand at
 * an NPC to talk to it, so your sprite often covers it.
 */
export function npcOver(npc: any, player: any, ownId: unknown, worldX: number, worldY: number): boolean {
  if (player.id === ownId) return true;
  const theirs = spot(player.renderPosition ?? player.position);
  return clicked([theirs, spot(npc.position)], worldX, worldY) !== theirs;
}

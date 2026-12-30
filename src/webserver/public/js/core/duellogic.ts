// What the duel UI says, apart from the page it is shown on (duel.ts), so it can be tested by itself.

/** A duel as the server tells of it when its countdown begins (DUEL_COUNTDOWN). */
export interface DuelState {
  duelId: string;
  center: { x: number; y: number };
  radiusPx: number;
  challengerId: string;
  acceptorId: string;
  challengerUsername: string;
  acceptorUsername: string;
  /** Whether leaving its ground loses it: the ground is drawn only then. Older servers do not say: it is taken as on. */
  avoidance: boolean;
  /** An image drawn at its center in place of the flag. */
  centerMarker?: string;
}

/** How a duel ended for the player looking at it. "none": nobody won it. */
export type DuelOutcome = "won" | "lost" | "none";

/** A name as the game shows names: with a capital. */
export const shownName = (username: unknown): string => {
  const name = String(username ?? "");
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** The other one of a duel, by name. */
export function opponentName(duel: Pick<DuelState, "challengerId" | "challengerUsername" | "acceptorUsername">, selfId: string): string {
  return shownName(duel.challengerId === selfId ? duel.acceptorUsername : duel.challengerUsername);
}

/** The duel as it is kept, from what DUEL_COUNTDOWN carries. */
export function duelStateOf(data: any): DuelState {
  return {
    duelId: String(data.duelId),
    center: { x: Number(data.center?.x) || 0, y: Number(data.center?.y) || 0 },
    radiusPx: Number(data.radiusPx) || 0,
    challengerId: String(data.challengerId),
    acceptorId: String(data.acceptorId),
    challengerUsername: String(data.challengerUsername ?? ""),
    acceptorUsername: String(data.acceptorUsername ?? ""),
    avoidance: data.avoidance !== false,
    centerMarker: typeof data.centerMarker === "string" && data.centerMarker ? data.centerMarker : undefined,
  };
}

/**
 * Whether a DUEL_COUNTDOWN tells of the duel that is on the screen already. A server node that takes the player over
 * in the middle of a duel marks what it says of it `resumed`.
 */
export function alreadyShown(data: any, shown: { duelId: string } | null): boolean {
  return data?.resumed === true && !!shown && shown.duelId === String(data.duelId);
}

/** Whether a DUEL_ENDED is to be shown: always, but one marked `resumed` only for the duel that is on the screen. */
export function endIsNews(data: any, shown: { duelId: string } | null): boolean {
  return data?.resumed !== true || (!!shown && shown.duelId === String(data?.duelId));
}

/** How a duel ended for this player, from what DUEL_ENDED carries. No winner: nobody won. */
export function duelOutcome(data: { winnerId?: string | null }, selfId: string): DuelOutcome {
  if (!data?.winnerId) return "none";
  return data.winnerId === selfId ? "won" : "lost";
}

/** The line of the result banner. */
export function duelResultText(reason: string, outcome: DuelOutcome): string {
  if (outcome === "none") {
    if (reason === "cancelled") return "The duel was called off.";
    if (reason === "no_action") return "Nobody attacked: the duel is a draw.";
    return "The duel ended in a draw.";
  }
  const won = outcome === "won";
  switch (reason) {
    case "defeat": return won ? "You won the duel!" : "You lost the duel.";
    case "forfeit": return won ? "Your opponent gave up. You win!" : "You gave up the duel.";
    case "left_radius": return won ? "Your opponent left the duel area. You win!" : "You left the duel area and lost.";
    case "no_action": return won ? "Your opponent did not fight. You win!" : "You did not attack in time and lost.";
    case "death": return won ? "Your opponent died. You win!" : "You died and lost the duel.";
    case "disconnect": return won ? "Your opponent left the game. You win!" : "You left the duel.";
    default: return won ? "You won the duel!" : "You lost the duel.";
  }
}

/** The number the countdown shows with this many whole seconds left; the word it ends on at none. */
export const countdownText = (secondsLeft: number): string => (secondsLeft > 0 ? String(Math.ceil(secondsLeft)) : "DUEL!");

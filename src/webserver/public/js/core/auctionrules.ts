// What the auction window shows before the server has answered: the sums of the engine's systems/auctionrules.ts, for display only. The server takes the real deposit and cut.

export interface Coins { gold: number; silver: number; copper: number }
export type TimeBand = "short" | "medium" | "long";

/** The hours a listing may run. */
export const AUCTION_HOURS = [2, 6, 12, 24] as const;

/** The terms the server sends with each list (the game settings in force); the price is in gold. */
export interface AuctionRules { cutPercent: number; depositPercent: number; depositMinCopper: number; priceMaxGold: number }

/** The game settings' defaults: what the window uses until a list has told it the terms in force. */
export const AUCTION_DEFAULTS: AuctionRules = { cutPercent: 5, depositPercent: 1, depositMinCopper: 10, priceMaxGold: 100000 };

/** The highest price a listing may ask, in copper: the rules' price in gold, or the default's. */
export const priceMaxWorth = (rules?: AuctionRules): number => (rules?.priceMaxGold ?? AUCTION_DEFAULTS.priceMaxGold) * 10000;

/** Coins as copper worth. */
export const worthOf = (coins: Partial<Coins>): number =>
  (Number(coins.gold) || 0) * 10000 + (Number(coins.silver) || 0) * 100 + (Number(coins.copper) || 0);

/** Copper worth as coins. */
export function coinsOf(worth: number): Coins {
  const total = Math.max(0, Math.floor(Number(worth) || 0));
  return { gold: Math.floor(total / 10000), silver: Math.floor((total % 10000) / 100), copper: total % 100 };
}

/** Coins in words, as "1g 5c": a part that is nothing is left out, and nothing at all is "0c". */
export function coinText(coins: Partial<Coins>): string {
  const gold = Math.max(0, Math.floor(Number(coins.gold) || 0));
  const silver = Math.max(0, Math.floor(Number(coins.silver) || 0));
  const copper = Math.max(0, Math.floor(Number(coins.copper) || 0));
  const parts: string[] = [];
  if (gold > 0) parts.push(`${gold}g`);
  if (silver > 0) parts.push(`${silver}s`);
  if (copper > 0 || parts.length === 0) parts.push(`${copper}c`);
  return parts.join(" ");
}

/** How long a listing has left, in a word. */
export function bandText(band: unknown): string {
  return band === "short" ? "Short" : band === "medium" ? "Medium" : "Long";
}

/** How long an open asked for waits for its first list before it is given up. */
export const PENDING_OPEN_MS = 5000;

/** Whether an open asked for at `pending.at` has waited too long by `now`. */
export const pendingLapsed = (pending: { at: number } | null, now: number): boolean =>
  pending !== null && now - pending.at >= PENDING_OPEN_MS;

/** Whether a list of auctioneer `npcId` is for this window: the auctioneer open, or the one the player asked to open. */
export const acceptsList = (openNpcId: number | null, pendingNpcId: number | null, npcId: number): boolean =>
  openNpcId === npcId || pendingNpcId === npcId;

/** Whether the player shown a listing is its seller, as the server says. */
export const isOwnListing = (listing: { own?: unknown }): boolean => listing.own === true;

/** An amount typed in a field, as a whole number from nothing to `most`. */
export function wholeAmount(value: unknown, most: number): number {
  // Text is read as the digits it starts with, so "1e3" or "0x10" is not taken as another number.
  const amount = typeof value === "string" ? parseInt(/^\d*/.exec(value)![0] || "0", 10) : Math.floor(Number(value) || 0);
  return Math.min(most, Math.max(0, amount));
}

/** An amount field's text with every character that is not a digit taken out, and the caret moved left by those taken out before it. */
export function digitsOnly(text: string, caret: number | null): { text: string; caret: number } {
  const at = caret ?? text.length;
  const before = text.slice(0, at).replace(/\D/g, "");
  return { text: before + text.slice(at).replace(/\D/g, ""), caret: before.length };
}

/** What a field being typed in shows after a redraw: the player's own text, unless the redraw shows another amount than it stands for (with `least` as the field's smallest amount). */
export const typedText = (typed: string, shown: string, least = 0): string =>
  Math.max(least, wholeAmount(typed, Infinity)) === wholeAmount(shown, Infinity) ? typed : shown;

/** The price of one item in a stack, rounded down. */
export const unitWorth = (priceWorth: number, quantity: number): number =>
  quantity > 0 ? Math.floor(priceWorth / quantity) : 0;

/** What listing for `hours` would cost and pay: the deposit (a share of the price, never under the least, for each 12 hours, prorated for shorter listings, rounded down, never under 1 copper while there is one), the house's cut (rounded down) and what the seller is left with. */
export function depositPreview(priceWorth: number, hours: number, rules: AuctionRules = AUCTION_DEFAULTS): { deposit: number; cut: number; payout: number } {
  const price = Math.max(0, Math.floor(Number(priceWorth) || 0));
  const twelveHours = Math.max(rules.depositMinCopper, Math.floor(price * rules.depositPercent / 100));
  const deposit = twelveHours > 0 ? Math.max(1, Math.floor(twelveHours * hours / 12)) : 0;
  const cut = Math.floor(price * rules.cutPercent / 100);
  return { deposit, cut, payout: price - cut };
}

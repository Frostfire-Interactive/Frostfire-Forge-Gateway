import { spellParticles } from "./particleregistry.js";
import { lowerSolid, raiseSolid } from "./handoffwalk.js";

/** The battle the player is in, as the engine shows it (engine src/socket/battlefield.ts): its score, its places and who is on their side. What draws it asks here. */

export type Side = 0 | 1;
export interface BattlePlace {
  id: string; name: string; kind: "camp" | "graveyard" | "tower" | "supply" | "captain" | "commander";
  x: number; y: number; owner: Side | null; contestedBy: Side | null; leftMs: number; destroyed: boolean; particle: string | null;
}
export interface BattleView {
  id: string; name: string; map: string; phase: "preparing" | "fighting" | "over"; side: Side; leftMs: number; riseMs: number | null;
  sides: Array<{ name: string; color: string; left: number; full: number; players: number }>;
  places: BattlePlace[];
  gates: Array<{ id: string; x: number; y: number; width: number; particle: string | null }>;
  reach: number;
  /** Watched from its map by staff, unseen: `side` means nothing then. */
  spectating?: true;
}

let view: BattleView | null = null;
/** When the view came (performance.now), to count its times on from. */
let shownAt = 0;
/** Someone the maps show: those of the player's side, or everyone for whoever only watches. */
export interface Mate { name: string; side: Side; x: number; y: number; dead: boolean }
const mates = new Map<string, Mate>();
const lower = (name: unknown) => String(name ?? "").toLowerCase();

/** What nobody holds, and what is left of a destroyed tower, on the maps. */
const NEUTRAL_COLOR = "#8d8577", RUIN_COLOR = "#4c463e";

export const battle = (): BattleView | null => view;
/** What is left now of a time the view gave. */
export const timeLeft = (ms: number, now = performance.now()): number => Math.max(0, ms - (now - shownAt));

/** The gates stand for as long as the engine says: nobody walks through them. */
export function raiseGates(): void {
  for (const gate of view?.gates ?? []) raiseSolid(gate.id, gate.x, gate.y, gate.width);
}

/** BATTLE_STATE: the battle as it is now, or null when the player is in none. */
export function setBattle(data: any, now = performance.now()): void {
  for (const gate of view?.gates ?? []) lowerSolid(gate.id);
  const next = data && Array.isArray(data.places) && Array.isArray(data.sides) ? (data as BattleView) : null;
  if (next?.id !== view?.id) mates.clear();
  view = next;
  shownAt = now;
  fires = null;
  raiseGates();
}

/** BATTLE_MATES: where everyone of the player's side is, or of both sides, each with theirs, for whoever only watches. */
export function setMates(data: any): void {
  mates.clear();
  if (!view || !Array.isArray(data)) return;
  for (const one of data) mates.set(lower(one.n), { name: String(one.n), side: one.s === 0 || one.s === 1 ? one.s : view.side, x: Number(one.x), y: Number(one.y), dead: !!one.d });
}
export const battleMates = (): IterableIterator<Mate> => mates.values();

/** The side a player of the battle is on, or null outside one (and until it is known who is with whom). */
export function sideOf(username: unknown): Side | null {
  if (!view || mates.size === 0) return null;
  const mate = mates.get(lower(username));
  return mate ? mate.side : view.spectating ? null : view.side === 0 ? 1 : 0;
}
/** Whether a player is on the other side, and so not shown on the minimap. Nobody is to whoever only watches. */
export const againstUs = (username: unknown): boolean => { const side = sideOf(username); return side !== null && !view!.spectating && side !== view!.side; };
/** Whether a creature of a side fights with the player; null when it has none. */
export const withUs = (side: unknown): boolean | null => (side !== 0 && side !== 1 ? null : !!view && !view.spectating && side === view.side);
export const sideColor = (side: Side | null): string => (side === null ? NEUTRAL_COLOR : view?.sides[side]?.color ?? NEUTRAL_COLOR);

/** The places as the maps show them. */
export interface BattlePin { place: BattlePlace; color: string; big: boolean; /** The time left until it changes hands, or null. */ leftMs: number | null }
export function battlePins(now = performance.now()): BattlePin[] {
  return (view?.places ?? []).filter((place) => place.kind !== "camp").map((place) => {
    const contested = place.contestedBy !== null;
    // One that is fought over blinks between who has it and who takes it.
    const holder = contested && Math.floor(now / 500) % 2 === 0 ? place.contestedBy : place.owner;
    return { place, color: place.destroyed ? RUIN_COLOR : sideColor(holder), big: place.kind === "commander", leftMs: contested ? timeLeft(place.leftMs, now) : null };
  });
}

/** Whether a flag can be used by the player's side now: one that is theirs and not fought over cannot. */
export function flagOpen(place: BattlePlace, side: Side): boolean {
  if (place.destroyed || (place.kind !== "graveyard" && place.kind !== "tower" && place.kind !== "supply")) return false;
  if (place.contestedBy !== null) return place.contestedBy !== side;
  return place.owner !== side;
}

/** The flag the player stands at and can use, or null. */
export function flagAt(x: number, y: number): BattlePlace | null {
  if (!view || view.spectating || view.phase !== "fighting") return null;
  let best: BattlePlace | null = null, nearest = view.reach;
  for (const place of view.places) {
    const far = Math.hypot(place.x - x, place.y - y);
    if (far > nearest || !flagOpen(place, view.side)) continue;
    best = place;
    nearest = far;
  }
  return best;
}

// ---- What burns: a flame on each flag in the color of who holds it, a tower that is taken, and the gates ----

const FLAG_FLAME = 9, TOWER_FIRE = 46;
type Fire = { key: string; x: number; y: number; covers: number; place: () => { x: number; y: number }; particles: any[] };
let fires: Fire[] | null = null;
const round = (radius: number) => () => {
  const out = Math.sqrt(Math.random()) * radius, turn = Math.random() * Math.PI * 2;
  return { x: Math.cos(turn) * out, y: Math.sin(turn) * out * 0.6 };
};

export function battleFires(): Fire[] {
  if (fires) return fires;
  const out: Fire[] = [];
  const add = (key: string, x: number, y: number, covers: number, place: Fire["place"], particle: string | null) => {
    const particles = particle ? spellParticles([particle]) : [];
    if (particles.length) out.push({ key: `battle:${key}:${particle}`, x, y, covers, place, particles });
  };
  for (const place of view?.places ?? []) {
    const burning = place.kind === "tower" && place.contestedBy !== null, radius = burning ? TOWER_FIRE : FLAG_FLAME;
    add(place.id, place.x, place.y, Math.PI * radius * radius, round(radius), place.particle);
  }
  for (const gate of view?.gates ?? []) add(gate.id, gate.x, gate.y, gate.width * 20, () => ({ x: (Math.random() - 0.5) * gate.width, y: (Math.random() - 0.5) * 12 }), gate.particle);
  return (fires = out);
}

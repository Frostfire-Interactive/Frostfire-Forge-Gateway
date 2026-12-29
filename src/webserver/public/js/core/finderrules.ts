import { nameWords } from "./listgroups.js";
import type { Entrance } from "./finder.js";

/** What the group finder's window (finder.ts) makes of what the engine says, apart from the page it is on. */

export type Role = "tank" | "healer" | "damage";
export type Roles = Record<Role, number>;
export const ROLES: readonly Role[] = ["tank", "healer", "damage"];
export const ROLE_NAMES: Record<Role, string> = { tank: "Tank", healer: "Healer", damage: "Damage" };

interface Goal { dungeonId: number; name: string; type: "dungeon" | "raid"; map: string; mode: string; label: string; slots: Roles }
export interface FinderStatus {
  queue: (Goal & { waitedMs: number; refill: boolean; role: Role; filled: Roles }) | null;
  check: (Goal & { match: string; role: Role; leftMs: number; answered: boolean; ready: number }) | null;
  group: (Goal & { entrance: Entrance | null; canRefill: boolean; filled: Roles }) | null;
}
export interface Boss { name: string; subname: string | null; level: number; type: string; head: any; abilities: string[] }
interface ModeOffer { mode: string; locked: string | null; level: number | null; gear: string }
export interface Offered {
  id: number; name: string; type: "dungeon" | "raid"; levels: [number, number] | null; slots: Roles; filled: Roles | null; refused: string | null; modes: ModeOffer[];
  bosses: Boss[]; picture: { map: { name: string; width: number; height: number }; x: number; y: number } | null;
}
export interface FinderOffer { roles: Role[]; role: Role; party: number; canQueue: string | null; modes: Array<{ mode: string; label: string }>; dungeons: Offered[]; abilities: Record<string, string> }

export interface Person { name: string; role: Role; level: number; className: string; spec: string | null; head: any }
interface Listed extends Person { id: string; dungeonId: number; mode: string; own: boolean }
export interface ListedGroup extends Listed { members: number; size: number; roles: Roles; asked: boolean }
export interface Board {
  mine: { id: string; kind: "player" | "group"; dungeonId: number; mode: string; leads: boolean } | null;
  groups: ListedGroup[]; players: Listed[]; asks: Person[];
}

/** "10 to 12", or "10" when it is one level. */
export const levelText = (levels: [number, number] | null): string => !levels ? "" : levels[0] === levels[1] ? `${levels[0]}` : `${levels[0]} to ${levels[1]}`;
export const sizeOf = (roles: Roles): number => ROLES.reduce((n, role) => n + roles[role], 0);

/** What there is on a page: each dungeon and raid that has it, its level, and why it is locked for this player. */
export function offeredIn(dungeons: readonly Offered[], wanted: string): Array<{ one: Offered; level: string; locked: string | null; gear: string }> {
  return dungeons.flatMap((one) => {
    const held = one.modes.find((each) => each.mode === wanted);
    return held ? [{ one, level: held.level === null ? levelText(one.levels) : `${held.level}`, locked: held.locked, gear: held.gear }] : [];
  });
}

/** What of the list is for this dungeon on this page. */
export const boardFor = (board: Board, dungeonId: number, mode: string): Pick<Board, "groups" | "players"> => {
  const here = (one: Listed) => one.dungeonId === dungeonId && one.mode === mode;
  return { groups: board.groups.filter(here), players: board.players.filter(here) };
};

/** "Level 50 Shadow Mage, Healer" */
export const personLine = (one: Person): string => `Level ${one.level} ${[one.spec, one.className].filter(Boolean).join(" ")}`.trim() + `, ${ROLE_NAMES[one.role]}`;
/** "1 tank, 2 damage" */
export const groupLine = (one: ListedGroup): string =>
  ROLES.filter((role) => one.roles[role]).map((role) => `${one.roles[role]} ${ROLE_NAMES[role].toLowerCase()}`).join(", ");

/** What a boss's tooltip says under its name: its level and kind, and what it can do. */
export const bossText = (boss: Boss, told: Record<string, string>): string => {
  const abilities = boss.abilities.map((name) => `${nameWords(name)}${told[name] ? `: ${told[name]}` : ""}`);
  return [`Level ${boss.level} ${boss.type}`, ...(abilities.length ? ["", ...abilities] : [])].join("\n");
};

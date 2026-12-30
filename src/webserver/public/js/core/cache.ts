import type { ProfessionsView } from "./professionrules.js";

import type { DuelState } from "./duellogic.ts";

class Cache {
  private static instance: Cache;

  players: Set<any> = new Set();
  onlinePlayers: Set<string> = new Set();
  /** The players this one ignores, in lower case, as the server last sent them. */
  ignored: Set<string> = new Set();
  /** Who leads the player's party, in lower case; null without one. */
  partyLeader: string | null = null;
  pendingPlayers: Map<string, any> = new Map();
  pendingEffects: Map<string, any[]> = new Map();
  npcs: any[] = [];
  audio: any[] = [];
  animations: Map<string, any> = new Map();
  mount: string | null = null;
  targetId: string | null = null;
  projectileIcons: Map<string, HTMLImageElement> = new Map();
  projectiles: Array<{
    from?: string;
    startX: number;
    startY: number;
    targetPlayerId: string;
    targetPos?: { x: number; y: number };
    currentX: number;
    currentY: number;
    startTime: number;
    duration: number;
    spell: string;
    isThrown?: boolean;
    particles?: any[];
    particleArrays?: Record<string, any[]>;
    lastEmitTime?: Record<string, number>;
  }> = [];
  // existing fields above...
  inventory: any[] = [];
  equipment: any = {};
  inventoryConfig: any = null;
  /** The player's professions, as the server last sent them (professions.ts). */
  professions: ProfessionsView | null = null;
  spells: Record<string, any> = {};
  collectables: any[] = [];
  spellLockoutUntil: number = 0;
  groundTargetingSpell: string | null = null;
  activeGroundAoeZones: Record<string, any> = {};
  /** The spells whose effects are on the player now. */
  ownSpells: Set<string> = new Set();
  groundAoeCastingPreviews: Record<string, any> = {};
  bags: any = {};
  loot: any[] = [];
  lootChests: any[] = [];
  skeletons: any[] = [];
  /** Whether the player's duel has begun (its countdown is over). */
  inDuel: boolean = false;
  /** The player's duel, from the moment its countdown begins until it is over: its ground and flag are drawn from it. */
  duel: DuelState | null = null;

  private constructor() {}

  static getInstance(): Cache {
    if (!Cache.instance) {
      Cache.instance = new Cache();
    }
    return Cache.instance;
  }
}

export default Cache;
import { initializeLayeredAnimation, updateLayeredAnimation, changeLayeredAnimation, getVisibleLayersSorted } from "./layeredAnimation.js";
import { createCachedImage, getCachedImage } from "./images.js";
import { getSkeletonSpriteUrl } from "./skeletons.js";
import { fontFor } from "./fonts.js";
import Cache from "./cache.js";
import { TARGET_ARROWS, ARROW_GAP, spriteArtTop, type ArrowPalette } from "./targetmarker.js";
import { drawOverheadPlate, headIn, plateOver, plateRows, platesLater, drawSign, topOver, type PlateSays } from "./overheadplate.js";
import { drawHeadEffects, effectsHigh, type HeadEffect } from "./overheadeffects.js";
import { nameAlpha } from "./namefade.js";
import { drawUnderFeet } from "./npcplate.js";
import { UNDER_FEET } from "./namesize.js";
import { snapWorld, unzoomAbout, worldZoom } from "./worldzoom.js";
import { drawCastBar, spellLabel } from "./castbar.js";
import type { BodyUse } from "./bodies.js";
import { clearGroundEffects, effectsOn, type EffectSource, latest } from "./effectparticles.js";
import { spellParticles } from "./particleregistry.js";
import { withUs } from "./battlestate.js";
import { anyAreas, clearAreas, drawAreas, hideWarning, landed, showWarning, type Area, type MarkedCast } from "./bossareas.js";
import { queuePaint } from "./glowqueue.js";
import { bodyNow, bodyOf, drawBody, type Body, type BodyPart, type ShownBody } from "./bodylook.js";
import { drawCharacterShadow, figureOf, type FigurePart } from "./charactershadow.js";
import { hoverLook } from "./hoverlight.js";
const cache = Cache.getInstance();

export interface CreatureView {
  id: number;
  /** Where its nameplate reaches past the sprite, from (renderX, renderY): sorted with it, so covered by what covers it. */
  nameplate?: { left: number; right: number; bottom: number } | null;
  templateId: number;
  name: string;
  subname: string | null;
  level: number;
  rank: "normal" | "elite" | "rare" | "rare_elite" | "boss";
  stance: "aggressive" | "neutral" | "passive";
  creatureType: string;
  /** The player whose minion it is. */
  owner?: string;
  /** The side of a battle it fights for. */
  side?: 0 | 1;
  health: number;
  maxHealth: number;
  x: number;
  y: number;
  dir: string;
  moving: boolean;
  state: string;
  victimId: string | null;
  /** Tap state for the local player: grey nameplate when "other". */
  tap: "none" | "mine" | "other";
  /** Local player may loot this corpse. */
  lootable: boolean;
  /** What the local player can do on this corpse, whether or not they have the profession for it. */
  uses?: BodyUse[];
  /** Snapshot form from the server; converted to castStart/castEnd on arrival. */
  casting: { spell: string; durationMs: number; remainingMs: number; targetId: string; areas?: Area[] } | null;
  cast: { spell: string; startedAt: number; endsAt: number; areas?: Area[]; particles?: any[] } | null;
  auras: Array<{ id: string; kind: string; spell?: string; debuff?: boolean; icon?: string | null; particles?: string[]; body?: Body; hit?: number; remainingMs: number; stacks: number }>;
  aurasAt: number;
  /** The particles its auras show, each with when it ends. */
  shows?: Array<{ particle: any; endsAt: number; hit?: number }>;
  spriteType: "animated" | "static" | "none";
  sprite: string | null;
  spriteLayers: any;
  scale: number;
  // Loaded client-side from spriteLayers.
  anim: any | null;
  staticImage: HTMLImageElement | null;
  /** When its sprite started loading (performance.now()), until it has; 0 once loaded, failed, or with none to load. */
  loadingSince: number;
  /** When it was first drawn (performance.now()), for its fade in; 0 until then. */
  shownAt: number;
  /** When it last moved (performance.now()); it walks only while moves keep coming (WALK_HOLD_MS). */
  movedAt: number;
  // Client-side interpolation between server positions.
  renderX: number;
  renderY: number;
  fromX: number;
  fromY: number;
  lerpStart: number;
}

export const creatures = new Map<number, CreatureView>();

// Server AI ticks every 100ms; interpolate across one tick.
const INTERPOLATION_MS = 125;
/** ms: one said to move that has not for this long stands. Its moves may be lost or come late, after the one that said it
 *  stopped (they are sent unordered), and one seen at a distance is said to move though it is not simulated: it ran in
 *  place until its next move. */
const WALK_HOLD_MS = 400;

/** Client target ids for creatures are prefixed so they never collide with player/NPC ids. */
export const CREATURE_TARGET_PREFIX = "c:";
export const creatureTargetKey = (id: number) => `${CREATURE_TARGET_PREFIX}${id}`;
export function parseCreatureTarget(targetId: unknown): number | null {
  if (typeof targetId !== "string" || !targetId.startsWith(CREATURE_TARGET_PREFIX)) return null;
  const id = Number(targetId.slice(CREATURE_TARGET_PREFIX.length));
  return Number.isFinite(id) ? id : null;
}

/** Live position of a creature by client target key or id, for projectiles and effects. */
export function creaturePositionFor(key: unknown): { x: number; y: number } | null {
  const id = typeof key === "number" ? key : parseCreatureTarget(key);
  if (id === null) return null;
  const c = creatures.get(id);
  return c ? { x: c.renderX, y: c.renderY } : null;
}

/** The creature with this client target key, for what is kept on it. */
export const creatureHost = (key: unknown): object | null => creatures.get(parseCreatureTarget(key) ?? NaN) ?? null;

/** px: a creature sent again further than this from where it is drawn is put straight there, not slid across. */
const SNAP_DISTANCE = 48;
/** ms: a sprite still loading after this long is given up on, and the creature is drawn without it. */
const SPRITE_WAIT_MS = 4000;

export function applyCreatureSpawn(data: any): void {
  const list = Array.isArray(data?.creatures) ? data.creatures : [];
  for (const c of list) {
    if (typeof c?.id !== "number") continue;
    const existing = creatures.get(c.id);
    const view = c as CreatureView;
    const now = performance.now();
    // Keep an already-loaded sprite when the same creature is re-sent.
    const sameSprite = !!existing && existing.templateId === view.templateId && existing.sprite === view.sprite;
    const slide = !!existing && sameSprite
      && (existing.state === "dead") === (view.state === "dead")
      && Math.hypot(existing.renderX - c.x, existing.renderY - c.y) <= SNAP_DISTANCE;
    view.renderX = slide ? existing!.renderX : c.x;
    view.renderY = slide ? existing!.renderY : c.y;
    view.fromX = view.renderX;
    view.fromY = view.renderY;
    view.lerpStart = now;
    view.movedAt = now;
    // One that slides on is already there; one put down somewhere new fades in again.
    view.shownAt = slide ? existing!.shownAt : 0;
    view.cast = c.casting
      ? { spell: c.casting.spell, startedAt: now - (c.casting.durationMs - c.casting.remainingMs), endsAt: now + c.casting.remainingMs, areas: c.casting.areas }
      : null;
    view.auras = Array.isArray(c.auras) ? c.auras : [];
    view.aurasAt = now;
    view.shows = shownBy(view);
    (view as any).effectSource = (existing as any)?.effectSource ?? null;
    view.anim = sameSprite ? existing!.anim : null;
    view.staticImage = sameSprite ? existing!.staticImage : null;
    view.loadingSince = sameSprite ? existing!.loadingSince : hasSpriteToLoad(view) ? now : 0;
    creatures.set(c.id, view);
    if (!sameSprite) void loadCreatureSprite(view);
  }
}

function hasSpriteToLoad(c: CreatureView): boolean {
  return !!c.spriteLayers && c.spriteType !== "none" && !!c.sprite && !spriteFailures.has(c.sprite);
}

function waitingForSprite(c: CreatureView, now: number): boolean {
  return c.state !== "dead" && c.loadingSince > 0 && now - c.loadingSince < SPRITE_WAIT_MS;
}

const spriteFailures = new Set<string>();

async function loadCreatureSprite(c: CreatureView): Promise<void> {
  try {
    await loadSprite(c);
  } finally {
    c.loadingSince = 0;
    const now = holderOf(c);
    if (now) now.loadingSince = 0;
  }
}

function holderOf(c: CreatureView): CreatureView | null {
  const now = creatures.get(c.id);
  return now && now.templateId === c.templateId && now.sprite === c.sprite ? now : null;
}

async function loadSprite(c: CreatureView): Promise<void> {
  const layers = c.spriteLayers;
  if (!hasSpriteToLoad(c)) return;
  try {
    if (c.spriteType === "static" && layers.body?.imageUrl) {
      const image = await createCachedImage(layers.body.imageUrl);
      const now = holderOf(c);
      if (now) now.staticImage = image;
      return;
    }
    if (c.spriteType === "animated" && layers.body) {
      const anim = await initializeLayeredAnimation(
        null,
        layers.body,
        layers.head || null,
        layers.helmet || null,
        layers.shoulderguards || null,
        layers.neck || null,
        layers.hands || null,
        layers.chest || null,
        layers.feet || null,
        layers.legs || null,
        layers.weapon || null,
        animationNameFor(c),
        { armorOffHandWeaponSprite: layers.offHandWeapon || null, armorBeltSprite: layers.belt || null, armorCapeSprite: layers.cape || null, armorWristguardsSprite: layers.wristguards || null }
      );
      const now = holderOf(c);
      if (now) now.anim = anim;
    }
  } catch (error) {
    // Fall back to the placeholder body; don't retry a broken sheet every spawn.
    spriteFailures.add(c.sprite!);
    console.error(`Creature sprite ${c.sprite} failed to load:`, error);
  }
}

function animationNameFor(c: CreatureView, now = performance.now()): string {
  const dir = c.dir || "down";
  if (c.cast && c.state !== "dead") return `cast_idle_${dir}`;
  if (c.moving && now - c.movedAt < WALK_HOLD_MS && c.state !== "dead") return `walk_${dir}`;
  return `idle_${dir}`;
}

/** entries: [id, x, y, dir, moving] */
export function applyCreatureMove(data: any): void {
  const entries = Array.isArray(data?.c) ? data.c : [];
  const now = performance.now();
  for (const e of entries) {
    if (!Array.isArray(e)) continue;
    const c = creatures.get(e[0]);
    if (!c) continue;
    c.fromX = c.renderX;
    c.fromY = c.renderY;
    c.lerpStart = now;
    c.x = e[1];
    c.y = e[2];
    c.dir = e[3];
    c.moving = e[4] === 1;
    c.movedAt = now;
  }
}

function updateRenderPosition(c: CreatureView, now: number): void {
  const t = Math.min(1, Math.max(0, (now - c.lerpStart) / INTERPOLATION_MS));
  c.renderX = c.fromX + (c.x - c.fromX) * t;
  c.renderY = c.fromY + (c.y - c.fromY) * t;
}

export function applyCreatureDespawn(data: any): number[] {
  const ids: number[] = Array.isArray(data?.ids) ? data.ids : [];
  for (const id of ids) {
    creatures.delete(id);
  }
  return ids;
}

export function applyCreatureState(data: any): void {
  const c = creatures.get(data?.id);
  if (!c) return;
  c.state = data.state;
  c.victimId = data.victimId ?? null;
}

export function applyCreatureHealth(data: any): void {
  const c = creatures.get(data?.id);
  if (!c) return;
  c.health = data.health;
  c.maxHealth = data.maxHealth;
}

export function applyCreatureTap(data: any): void {
  const c = creatures.get(data?.id);
  if (c) c.tap = data.tap;
}

export function applyCreatureLootable(data: any): void {
  const c = creatures.get(data?.id);
  if (c) c.lootable = !!data.lootable;
}

/** What can be done on a corpse changed: someone was first, or its loot is gone. */
export function applyCreatureUses(data: any): void {
  const c = creatures.get(data?.id);
  if (c) c.uses = Array.isArray(data.uses) ? data.uses : [];
}

/** "+N XP" over the local player. */
export function applyCreatureXp(data: any, localPlayerId: string | null): void {
  if (!localPlayerId || !(data?.amount > 0)) return;
  floatingTexts.push({
    creatureId: data.creatureId,
    playerId: localPlayerId,
    text: `+${data.amount} XP`,
    color: "#c080ff",
    size: 14,
    start: performance.now(),
    jitter: 0,
  });
}

export function applyCreatureCast(data: any): void {
  const c = creatures.get(data?.id);
  if (!c) return;
  const now = performance.now();
  const lasts = Number(data.durationMs) || 0;
  c.cast = { spell: String(data.spell), startedAt: now, endsAt: now + lasts, areas: Array.isArray(data.areas) ? data.areas : undefined, particles: spellParticles(data.particles) };
  if (data.warning) showWarning(String(data.warning), lasts);
}

export function applyCreatureCastEnd(data: any): void {
  const c = creatures.get(data?.id);
  if (!c) return;
  if (c.cast?.areas) {
    if (data.result === "success") landed({ ...c.cast, areas: c.cast.areas }, playerSpot);
    else hideWarning();
  }
  c.cast = null;
  if (data.result === "interrupted") {
    floatingTexts.push({ creatureId: c.id, playerId: null, text: "Interrupted", color: "#ff9040", size: 13, start: performance.now(), jitter: 0 });
  }
}

export function applyCreatureAuras(data: any): void {
  const c = creatures.get(data?.id);
  if (!c) return;
  c.auras = Array.isArray(data.auras) ? data.auras : [];
  c.aurasAt = performance.now();
  c.shows = shownBy(c);
}

/** The particles a creature's auras name, whole. */
const shownBy = (c: CreatureView): CreatureView["shows"] =>
  c.auras.flatMap((aura) => spellParticles(aura.particles).map((particle) => ({ particle, endsAt: c.aurasAt + aura.remainingMs, hit: aura.hit })));

/** The particles spells show on the creatures in view, each source to be drawn with the rest. */
export function creatureEffects(inView: (x: number, y: number) => boolean, now = performance.now()): EffectSource[] {
  const out: EffectSource[] = [];
  for (const c of creatures.values()) {
    if (!c.shows?.length && !(c as any).effectSource) continue;
    if (!inView(c.renderX, c.renderY)) continue;
    const wanted: any[] = [];
    let hits: Map<string, number> | null = null;
    for (const { particle, endsAt, hit } of c.shows ?? []) {
      if (endsAt <= now) continue;
      wanted.push(particle);
      if (hit) latest((hits ??= new Map()), particle.name, hit);
    }
    const source = effectsOn(c, c.renderX, c.renderY, wanted, hits);
    if (source) out.push(source);
  }
  return out;
}

/** Where a player is drawn, for a mark that stays on them. */
function playerSpot(id: string): { x: number; y: number } | null {
  for (const p of cache.players as any) if (p?.id === id) return p.renderPosition ?? p.position ?? null;
  return null;
}

/** The ground the creatures' abilities mark, under everyone who stands on it. */
export function drawMarkedGround(ctx: CanvasRenderingContext2D): void {
  const casts: MarkedCast[] = [];
  for (const c of creatures.values()) if (c.cast?.areas && c.state !== "dead") casts.push(c.cast as MarkedCast);
  if (!anyAreas(casts)) return;
  drawAreas(ctx, casts, playerSpot);
  // once more above the night, a storm or a cave's dark, where it would hardly be seen
  queuePaint(ctx.getTransform(), (lit) => drawAreas(lit, casts, playerSpot));
}

export function clearCreatures(): void {
  creatures.clear();
  clearAreas();
  clearGroundEffects();
  hideWarning();
  floatingTexts.length = 0;
}

// ------------------------------------------------------------- combat text

interface FloatingText {
  /** Null for experience no creature gave. */
  creatureId: number | null;
  /** Player id when the text belongs over a player instead of the creature. */
  playerId: string | null;
  text: string;
  color: string;
  size: number;
  start: number;
  jitter: number;
}

const floatingTexts: FloatingText[] = [];
const FLOAT_MS = 1200;

const TEXT_STYLES: Record<string, { color: string; label?: string; size: number }> = {
  hit: { color: "#ffffff", size: 14 },
  spell: { color: "#ffe066", size: 14 },
  crit: { color: "#ffffff", size: 20 },
  crush: { color: "#ff6060", size: 20 },
  glancing: { color: "#cccccc", size: 12 },
  miss: { color: "#ffffff", label: "Miss", size: 13 },
  dodge: { color: "#ffffff", label: "Dodge", size: 13 },
  parry: { color: "#ffffff", label: "Parry", size: 13 },
  evade: { color: "#ffffff", label: "Evading", size: 13 },
  immune: { color: "#ffffff", label: "Immune", size: 13 },
  resist: { color: "#b0b0ff", label: "Resist", size: 13 },
  heal: { color: "#40ff60", size: 14 },
  interrupted: { color: "#ff9040", label: "Interrupted", size: 13 },
};

/** data: { creatureId, targetId, sourceId, kind, amount } */
export function applyCreatureCombatText(data: any): void {
  // Interrupts are shown from CREATURE_CAST_END so stuns and kicks look the same.
  if (!data || data.kind === "interrupted") return;
  const onCreature = typeof data.targetId === "string" && data.targetId.startsWith("creature:");
  if (onCreature && !creatures.has(data.creatureId)) return;
  const style = TEXT_STYLES[data.kind] ?? TEXT_STYLES.hit;
  // Damage numbers on players already arrive through UPDATESTATS; only show avoidance there.
  if (!onCreature && !style.label) return;
  const emphasis = data.kind === "crit" || data.kind === "crush" ? "!" : "";
  floatingTexts.push({
    creatureId: data.creatureId,
    playerId: onCreature ? null : data.targetId,
    text: style.label ?? `${data.kind === "heal" ? "+" : ""}${data.amount}${emphasis}`,
    color: style.color,
    size: style.size,
    start: performance.now(),
    jitter: Math.random() * 20 - 10,
  });
  if (floatingTexts.length > 100) floatingTexts.splice(0, floatingTexts.length - 100);
}

/** Extra world pixels around a creature that still count as a mouse click on it. */
export const CLICK_SLOP = 10;

export function creatureAt(worldX: number, worldY: number, corpses = false, slop = 0): CreatureView | null {
  let best: CreatureView | null = null;
  let bestDist = Infinity;
  const now = performance.now();
  for (const c of creatures.values()) {
    if ((c.state === "dead") !== corpses || onOurSide(c)) continue;
    // Not drawn yet, so not there to be clicked.
    if (waitingForSprite(c, now)) continue;
    const radius = 24 * (c.scale || 1) + slop;
    const d = Math.hypot(worldX - c.renderX, worldY - c.renderY);
    if (d <= radius && d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return best;
}

const TAPPED_COLOR = "#8f8f8f";

const STANCE_COLORS: Record<CreatureView["stance"], string> = {
  aggressive: "#ff4040",
  neutral: "#ffff40",
  passive: "#80e080",
};

/** Whether a name is the player's own or of someone in their party; set by creatureinput.ts. */
let ours: (username: string) => boolean = () => false;
export const setOurs = (fn: typeof ours): void => { ours = fn; };
/** The player's own level; set there as well. */
let ownLevel: () => number = () => 0;
export const setOwnLevel = (fn: typeof ownLevel): void => { ownLevel = fn; };

/** A minion of the player's or of someone in their party, or one of their side in a battle: it cannot be attacked, so a click goes past it. */
const onOurSide = (c: CreatureView): boolean => (c.owner ? ours(c.owner) : withUs(c.side) === true);

/** The target arrow's colours for a creature: grey for a corpse or when someone else tagged it, else by its stance, as its name is. */
function arrowPalette(c: CreatureView): ArrowPalette {
  if (onOurSide(c)) return TARGET_ARROWS.friendly;
  if (c.owner) return TARGET_ARROWS.neutral;
  if (c.state === "dead" || c.tap === "other") return TARGET_ARROWS.tapped;
  if (c.stance === "aggressive") return TARGET_ARROWS.hostile;
  if (c.stance === "passive") return TARGET_ARROWS.friendly;
  return TARGET_ARROWS.neutral;
}

export function targetArrowFor(c: CreatureView): { x: number; tipY: number; palette: ArrowPalette; alpha: number } | null {
  // Not drawn yet (its sprite is loading, or it is out of view): nothing over it either.
  if (!c.shownAt) return null;
  let tipY: number;
  if (c.state === "dead") {
    tipY = c.renderY - 10 - CORPSE_SKELETON_SIZE / 2 - ARROW_GAP;
  } else {
    // Over the plate and the effects on it.
    tipY = c.renderY - overCreature(c) - 4;
  }
  return { x: c.renderX, tipY, palette: arrowPalette(c), alpha: fadeOf(c) };
}

let lastRenderAt = 0;

export function stepCreatures(isInView: (x: number, y: number) => boolean): CreatureView[] {
  const now = performance.now();
  const deltaSeconds = Math.min(0.1, lastRenderAt ? (now - lastRenderAt) / 1000 : 0);
  lastRenderAt = now;
  const inView: CreatureView[] = [];
  for (const c of creatures.values()) {
    updateRenderPosition(c, now);
    if (c.anim) {
      const wanted = animationNameFor(c, now);
      if (c.anim.currentAnimationName !== wanted) void changeLayeredAnimation(c.anim, wanted);
      updateLayeredAnimation(c.anim, deltaSeconds);
    }
    if (waitingForSprite(c, now)) continue;
    if (!isInView(c.renderX, c.renderY)) continue;
    // The fade in starts the first time it is drawn.
    if (!c.shownAt) c.shownAt = now;
    inView.push(c);
  }
  return inView;
}

/** Combat text over creatures and players; drawn after every character so none of them covers it. */
export function drawFloatingTexts(
  ctx: CanvasRenderingContext2D,
  playerPosition: (playerId: string) => { x: number; y: number } | null,
  /** Draws what is over a player as they are drawn (renderer.ts withPlayer). */
  over: (playerId: string, draw: () => void) => void = (_, draw) => draw(),
): void {
  if (floatingTexts.length === 0) return;
  const now = performance.now();
  ctx.save();
  ctx.textAlign = "center";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const t = floatingTexts[i];
    const age = now - t.start;
    if (age >= FLOAT_MS) {
      floatingTexts.splice(i, 1);
      continue;
    }
    let anchor: { x: number; y: number } | null = null;
    if (t.playerId) {
      anchor = playerPosition(t.playerId);
    } else {
      const c = t.creatureId === null ? undefined : creatures.get(t.creatureId);
      if (c) anchor = { x: c.renderX, y: c.renderY - 30 * (c.scale || 1) };
    }
    if (!anchor) continue;
    const progress = age / FLOAT_MS;
    ctx.globalAlpha = 1 - progress * progress;
    // Numbers use the hotbar's font; words ("Miss", "Evading") the text font.
    ctx.font = `bold ${t.size}px ${fontFor(t.text)}`;
    // (on whole pixels, as the numbers over players: the picture of one is then painted once, not in every frame)
    const atX = snapWorld(anchor.x), atY = snapWorld(anchor.y), x = atX + Math.round(t.jitter);
    // (over the body, so that the plate over the head stays readable)
    const y = atY + 22 - Math.round(progress * 30);
    // One size on the screen at any zoom, rising from the anchor.
    ctx.save();
    unzoomAbout(ctx, atX, atY);
    const write = () => {
      ctx.strokeText(t.text, x, y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, x, y);
    };
    if (t.playerId) over(t.playerId, write);
    else write();
    ctx.restore();
  }
  ctx.restore();
}

export const FEET_FRACTION = 0.25;

function spriteMetrics(c: CreatureView): { height: number; feetY: number } | null {
  const scale = c.scale > 0 ? c.scale : 1;
  if (c.anim) {
    let height = 0;
    for (const layer of getVisibleLayersSorted(c.anim)) {
      if (!layer.frames.length) continue;
      const frame = layer.frames[layer.currentFrame];
      if (!frame?.imageElement?.complete || !frame.imageElement.naturalWidth) continue;
      height = Math.max(height, frame.height * scale);
    }
    return height > 0 ? { height, feetY: c.renderY + height * FEET_FRACTION } : null;
  }
  const img = c.staticImage;
  if (img?.complete && img.naturalWidth > 0) {
    const height = img.height * scale;
    return { height, feetY: c.renderY + height * FEET_FRACTION };
  }
  return null;
}

/** How the auras on a creature, and the mouse over it, change its own look now, or null. */
function creatureBody(c: CreatureView): ShownBody | null {
  const since = performance.now() - (c.aurasAt || 0);
  return hoverLook(c, bodyNow(c, bodyOf(c.auras?.filter((aura) => aura.body && aura.remainingMs > since))));
}

/** `turned`: its layers seen from the other side. `still`: a second picture of it (bodylook.ts). */
function drawCreatureSprite(ctx: CanvasRenderingContext2D, c: CreatureView, turned: any[] | null = null, still = false): number {
  const scale = c.scale > 0 ? c.scale : 1;
  const body = creatureBody(c);
  const parts: BodyPart[] = [];
  // Whole pixels of the art from a pixel of the screen, as a player's (layercanvas.ts): its name moves with it.
  const x = snapWorld(c.renderX), y = snapWorld(c.renderY);
  const draw = (image: CanvasImageSource, width: number, height: number, ox: number, oy: number, head = false): void => {
    if (body) {
      parts.push({ image, x: ox - width / 2, y: oy - height / 2, width, height, head });
      return;
    }
    ctx.drawImage(
      image,
      x + Math.round((ox - width / 2) * scale),
      y + Math.round((oy - height / 2) * scale),
      Math.round(width * scale),
      Math.round(height * scale)
    );
  };

  if (c.anim) {
    const layers = turned ?? getVisibleLayersSorted(c.anim);
    let height = 0;
    ctx.imageSmoothingEnabled = false;
    for (const layer of layers) {
      if (!layer.frames.length) continue;
      const frame = layer.frames[layer.currentFrame];
      if (!frame?.imageElement?.complete || !frame.imageElement.naturalWidth) continue;
      draw(frame.imageElement, frame.width, frame.height, frame.offset?.x || 0, frame.offset?.y || 0, layer.type === "head");
      height = Math.max(height, frame.height * scale);
    }
    if (body) drawBody(ctx, c, parts, body, x, y, scale, still);
    return height;
  }
  const img = c.staticImage;
  if (img?.complete && img.naturalWidth > 0) {
    ctx.imageSmoothingEnabled = false;
    draw(img, img.width, img.height, 0, 0);
    if (body) drawBody(ctx, c, parts, body, x, y, scale, still);
    return img.height * scale;
  }
  return 0;
}

/** A creature once more, for its reflection. */
export function drawCreatureAgain(ctx: CanvasRenderingContext2D, c: CreatureView, turned: any[] | null): void {
  ctx.globalAlpha = fadeOf(c);
  drawCreatureSprite(ctx, c, turned, true);
  ctx.globalAlpha = 1;
}

/** Longest edge of a corpse skeleton, matching player death markers. */
const CORPSE_SKELETON_SIZE = 56;

function drawCreatureCorpse(ctx: CanvasRenderingContext2D, c: CreatureView): void {
  const img = getCachedImage(getSkeletonSpriteUrl());
  if (!img.complete || img.naturalWidth === 0) return;
  const fit = Math.min(1, CORPSE_SKELETON_SIZE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * fit));
  const h = Math.max(1, Math.round(img.naturalHeight * fit));
  const x = c.renderX;
  const y = c.renderY;

  const fade = fadeOf(c);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = fade;
  // Same placement as player skeletons (skeletons.ts).
  ctx.drawImage(img, Math.round(x - w / 2), Math.round(y - h / 2 - 10), w, h);
  if (c.lootable) drawLootSparkles(ctx, c, x, y - 10, w, fade);
  ctx.restore();
}

/** How many sparkles rise from a lootable corpse at once, and how long each takes to rise and fade. */
const LOOT_SPARKLES = 7;
const LOOT_SPARKLE_MS = 1600;
/** How far a sparkle rises before it is gone. */
const LOOT_SPARKLE_RISE = 30;

function drawLootSparkles(ctx: CanvasRenderingContext2D, c: CreatureView, x: number, y: number, width: number, fade: number): void {
  const now = performance.now();
  for (let i = 0; i < LOOT_SPARKLES; i++) {
    // A fixed spread per sparkle; every cycle it starts again a little to one side.
    const seed = Math.sin((c.id + 1) * 12.9898 + i * 78.233) * 43758.5453;
    const offset = seed - Math.floor(seed);
    const t = ((now + offset * LOOT_SPARKLE_MS + (i * LOOT_SPARKLE_MS) / LOOT_SPARKLES) % LOOT_SPARKLE_MS) / LOOT_SPARKLE_MS;
    const cycle = Math.floor((now + offset * LOOT_SPARKLE_MS + (i * LOOT_SPARKLE_MS) / LOOT_SPARKLES) / LOOT_SPARKLE_MS);
    const lane = Math.sin((cycle + 1) * 3.7 + i * 1.9);
    const sx = x + lane * width * 0.35 + Math.sin(t * Math.PI * 2 + i) * 2;
    const sy = y + 8 - t * LOOT_SPARKLE_RISE;
    // Fades in quickly, out slowly, and twinkles on the way up.
    const alpha = Math.min(1, t * 6) * (1 - t) * (0.7 + 0.3 * Math.sin(now * 0.02 + i * 2));
    const size = 1.5 + (1 - t) * 2;
    ctx.globalAlpha = Math.max(0, alpha) * fade;
    ctx.fillStyle = "#fff6c0";
    ctx.strokeStyle = "#ffcc33";
    ctx.lineWidth = 1;
    // A four-pointed star: a thin cross with a bright centre. (Each line by itself: the graphics card draws a line without a picture.)
    ctx.beginPath();
    ctx.moveTo(sx, sy - size * 2);
    ctx.lineTo(sx, sy + size * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(sx - size * 2, sy);
    ctx.lineTo(sx + size * 2, sy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sx, sy, size * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = fade;
}

/** ms: how long a creature takes to fade in when it first shows. */
const FADE_IN_MS = 400;

/** How far a creature has faded in, 0 to 1: everything of it is drawn this much. */
function fadeOf(c: CreatureView): number {
  if (!c.shownAt) return 1;
  return Math.min(1, Math.max(0, (performance.now() - c.shownAt) / FADE_IN_MS));
}

/** Radius of the placeholder body drawn while a creature has no sprite. */
const bodyRadius = (c: CreatureView): number => 14 * (c.scale || 1);

/** Where a creature touches the ground: its sprite's feet, or the bottom of the placeholder body. */
function groundLine(c: CreatureView, metrics: { feetY: number } | null): number {
  return metrics ? metrics.feetY : c.renderY + 8 + bodyRadius(c) * 0.9;
}

/** What its shadow is the outline of. */
function creatureFigure(c: CreatureView, above: number): FigurePart[] {
  const scale = c.scale > 0 ? c.scale : 1, image = c.staticImage;
  if (c.anim) return figureOf(getVisibleLayersSorted(c.anim), above, scale);
  if (!image?.complete || !image.naturalWidth) return [];
  return [{ image, left: -image.width * scale / 2, top: -image.height * scale / 2 - above, width: image.width * scale, height: image.height * scale }];
}

/** The line a living creature is depth-sorted by against the other characters. */
export function creatureFeetY(c: CreatureView): number {
  return groundLine(c, spriteMetrics(c));
}

export function drawCreature(ctx: CanvasRenderingContext2D, c: CreatureView, targeted: boolean): void {
  if (c.state === "dead") {
    drawCreatureCorpse(ctx, c);
    return;
  }
  const radius = bodyRadius(c);
  // Server anchor matches players: horizontal centre, footprint below y.
  const cx = snapWorld(c.renderX);
  const cy = snapWorld(c.renderY) + 8;
  const fade = fadeOf(c);

  ctx.save();
  ctx.globalAlpha = fade;

  const metrics = spriteMetrics(c);
  const under = groundLine(c, metrics) - c.renderY, groundY = cy - 8 + under;
  const groundRx = metrics ? Math.max(radius, 10 * (c.scale || 1)) : radius;

  // A shadow as players have (player.ts show()). A target has an arrow over its head (targetArrowFor).
  drawCharacterShadow(ctx, cx, groundY, groundRx, groundRx * 0.4, 1 - (creatureBody(c)?.clear ?? 0), creatureFigure(c, under));

  // Sprite if loaded, otherwise the placeholder body.
  const spriteHeight = drawCreatureSprite(ctx, c);
  if (spriteHeight === 0) {
    ctx.fillStyle = "#7a5c3e";
    ctx.strokeStyle = targeted ? "#ffffff" : "rgba(0, 0, 0, 0.8)";
    ctx.lineWidth = targeted ? 2 : 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.globalAlpha = fade;

  const says = saysOf(c);
  platesLater(c, snapWorld(c.renderY), (on) => showPlate(on, c, cx, cy - 8, says), false, targeted);
  // Its title under the feet, where a player's guild is.
  if (!c.subname) c.nameplate = null;
  else drawSign(ctx, c, snapWorld(c.renderY), says.clear, (on) => {
    const reach = drawUnderFeet(on, c.subname, cx, groundY + UNDER_FEET, worldZoom());
    c.nameplate = reach ? { left: reach.half + 2, right: reach.half + 2, bottom: groundY + UNDER_FEET + reach.below + 2 - c.renderY } : null;
  });
  ctx.restore();
}

/** From a creature's spot up to the top of its head, in the world. */
function headOf(c: CreatureView): number {
  const scale = c.scale > 0 ? c.scale : 1, layers = c.anim?.layers;
  // (what it holds up does not count when it has a head)
  if (layers?.head) return topOver(c, headIn(layers) * scale || null, scale);
  const top = spriteArtTop(c.anim, c.staticImage, 0, scale);
  return topOver(c, top === null ? null : -top, scale);
}

/** What the plate over its head says: as a player's, with the name in the color of how it stands to the player. */
function saysOf(c: CreatureView): PlateSays {
  const color = onOurSide(c) ? STANCE_COLORS.passive : c.owner ? STANCE_COLORS.neutral : c.tap === "other" ? TAPPED_COLOR : STANCE_COLORS[c.stance] || STANCE_COLORS.neutral;
  return { bar: c.maxHealth > 0, cast: c.maxHealth > 0, name: c.name, color, clear: fadeOf(c) * nameAlpha(c, parseCreatureTarget(cache.targetId) === c.id), level: c.level, ownLevel: ownLevel(), health: c.health, most: c.maxHealth };
}

/** The effects shown over it: buffs first, then debuffs. */
function shownAuras(c: CreatureView): HeadEffect[] {
  const elapsed = performance.now() - (c.aurasAt || 0);
  return (c.auras || [])
    .filter((aura) => aura.kind !== "visual" && aura.remainingMs > elapsed)
    .map((aura) => ({ icon: aura.icon || (aura.spell && cache.spells?.[aura.spell]?.spriteUrl), bad: aura.debuff ?? aura.kind !== "hot", stacks: aura.stacks, leftMs: aura.remainingMs - elapsed }))
    .sort((a, b) => Number(a.bad) - Number(b.bad))
    .slice(0, 10);
}

/** From its spot up to the top of its plate and the effects on it, in the world. */
function overCreature(c: CreatureView): number {
  const zoom = worldZoom();
  return plateOver(headOf(c), saysOf(c), zoom) + effectsHigh(shownAuras(c).length) / zoom;
}

/** The plate over its head with the cast bar on it and the effects over it, as players have. */
function showPlate(ctx: CanvasRenderingContext2D, c: CreatureView, x: number, y: number, says: PlateSays): void {
  const zoom = worldZoom(), head = headOf(c), over = plateOver(head, says, zoom);
  ctx.save();
  drawOverheadPlate(ctx, x, y, head, zoom, says);
  ctx.globalAlpha = says.clear;
  if (c.cast && says.cast) {
    const total = Math.max(1, c.cast.endsAt - c.cast.startedAt), progress = Math.max(0, Math.min(1, (performance.now() - c.cast.startedAt) / total));
    drawCastBar(ctx, x, y - over + plateRows(says).cast / zoom, zoom, spellLabel(c.cast.spell), progress, "casting", total * (1 - progress));
  }
  drawHeadEffects(ctx, shownAuras(c), x, y - over);
  ctx.restore();
}

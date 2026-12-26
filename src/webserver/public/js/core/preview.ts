import Cache from "./cache.js";
import { cachedPlayerId } from "./socket.js";
import { bodyNow, bodyOf } from "./bodylook.js";
import { hidesLook, isLook, lookParticles } from "./classlooks.js";
import { dropLook, effectsOn, lookOn, wornOn, type EffectSource } from "./effectparticles.js";
import { isGlowing, setGlowing } from "./glowqueue.js";
import { drawLayers } from "./layercanvas.js";
import { fitToScreen } from "./pixelfit.js";
import { initializeLayeredAnimation, updateLayeredAnimation, getVisibleLayersSorted, wornExtras } from "./layeredAnimation.js";

// Character sheet player preview: a dedicated idle LayeredAnimation built
// from the current player's spriteData (live equipment), drawn onto
// #stat-screen-preview while the sheet is open. A separate instance is used
// so the in-world animation state is never disturbed.
/** How large the character is in a UI that is not zoomed (pixelfit.ts). */
const PREVIEW_SCALE = 2;

let rafId: number | null = null;
let previewAnim: any = null;
// Rebuild key: spriteData reference (self) or live animation reference (other).
let previewKey: any = null;
let previewSubject: { kind: "self" } | { kind: "other"; id: string } | null = null;
let buildInFlight = false;
let buildToken = 0;
let lastFrameTime = 0;
/** The character on the sheet as what draws looks and effects knows one: its smoke and its particles are its own, not those of the one in the world. */
let wearer: any = {};

function getCanvas(): HTMLCanvasElement | null {
  return document.getElementById("stat-screen-preview") as HTMLCanvasElement | null;
}

function isSheetOpen(): boolean {
  return document.getElementById("stat-screen")?.style.display === "block";
}

function currentSpriteData(): any | null {
  const cache = Cache.getInstance();
  const me = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId) as any;
  return me?.spriteData ?? null;
}

function findPlayer(id: string): any | null {
  const cache = Cache.getInstance();
  return (Array.from(cache.players).find((p: any) => String(p.id) === String(id)) as any) ?? null;
}

function templatesFromLiveAnim(live: any): any | null {
  if (!live?.layers) return null;
  const L = live.layers;
  return {
    bodySprite: L.body?.spriteSheet ?? null,
    headSprite: L.head?.spriteSheet ?? null,
    armorHelmetSprite: L.armor_helmet?.spriteSheet ?? null,
    armorShoulderguardsSprite: L.armor_shoulderguards?.spriteSheet ?? null,
    armorNeckSprite: L.armor_neck?.spriteSheet ?? null,
    armorHandsSprite: L.armor_hands?.spriteSheet ?? null,
    armorChestSprite: L.armor_chest?.spriteSheet ?? null,
    armorFeetSprite: L.armor_feet?.spriteSheet ?? null,
    armorLegsSprite: L.armor_legs?.spriteSheet ?? null,
    // The weapon layer carries the off hand item too; alone, the layer's own sheet is the off hand's (layeredAnimation.ts).
    armorWeaponSprite: L.armor_weapon?.offHandOnly ? null : L.armor_weapon?.spriteSheet ?? null,
    armorOffHandWeaponSprite: (L.armor_weapon?.offHandOnly ? L.armor_weapon.spriteSheet : L.armor_weapon?.offHand?.spriteSheet) ?? null,
    armorBeltSprite: L.armor_belt?.spriteSheet ?? null,
    armorCapeSprite: L.armor_cape?.spriteSheet ?? null,
    armorWristguardsSprite: L.armor_wristguards?.spriteSheet ?? null,
  };
}

/** The own player's body and head as the game draws them, for the item preview. */
export function ownCharacter(): { bodySprite: any; headSprite: any } {
  const me = findPlayer(String(cachedPlayerId));
  const look = me?.spriteData?.bodySprite ? me.spriteData : templatesFromLiveAnim(me?.layeredAnimation);
  return { bodySprite: look?.bodySprite ?? null, headSprite: look?.headSprite ?? null };
}

/** A character in these sprites, standing, without a mount. */
const standing = (spriteData: any): Promise<any> => (initializeLayeredAnimation as any)(
  null,
  spriteData.bodySprite || null,
  spriteData.headSprite || null,
  spriteData.armorHelmetSprite || null,
  spriteData.armorShoulderguardsSprite || null,
  spriteData.armorNeckSprite || null,
  spriteData.armorHandsSprite || null,
  spriteData.armorChestSprite || null,
  spriteData.armorFeetSprite || null,
  spriteData.armorLegsSprite || null,
  spriteData.armorWeaponSprite || null,
  "idle",
  wornExtras(spriteData)
);

async function rebuild(spriteData: any, key: any): Promise<void> {
  const token = ++buildToken;
  try {
    const anim = await standing(spriteData);
    buildInFlight = false;
    if (token !== buildToken || rafId === null) return;
    previewAnim = anim;
    previewKey = key;
  } catch (e) {
    buildInFlight = false;
    console.error("Error building stat preview animation:", e);
  }
}

/** What the player on the sheet has on them now, as in the world: what their looks give off, and what their effects do. */
function sourcesOf(subject: any): EffectSource[] {
  const hidden = !subject || hidesLook(subject), shown: any[] = [];
  for (const effect of subject?.activeEffects ?? []) if (effect.endTime > Date.now() && !isLook(effect) && Array.isArray(effect.particles)) shown.push(...effect.particles);
  const look = lookOn(wearer, 0, 0, hidden ? null : lookParticles(subject.activeEffects)), effects = effectsOn(wearer, 0, 0, shown);
  return [...(look ? [look] : []), ...(effects ? [wornOn(effects, wearer)] : [])];
}

/** The character with its looks, its middle at (0, 0) of the canvas as it is moved and scaled. */
function drawCharacter(ctx: CanvasRenderingContext2D, dt: number): void {
  const subject = previewSubject && findPlayer(previewSubject.kind === "self" ? String(cachedPlayerId) : previewSubject.id);
  wearer.layeredAnimation = previewAnim;
  const sources = sourcesOf(subject);
  const particles = (front: boolean) => {
    // (those from layer 3 on are before a character, as in renderer.ts)
    for (const source of sources) for (const particle of source.particles) if ((particle.zIndex || 3) >= 3 === front) source.updateParticle(particle, source, ctx, dt);
  };
  particles(false);
  ctx.imageSmoothingEnabled = false;
  drawLayers(ctx, getVisibleLayersSorted(previewAnim), 0, 0, { body: bodyNow(wearer, !subject || hidesLook(subject) ? null : bodyOf(subject.activeEffects)), host: wearer });
  particles(true);
}

function drawPreview(dt: number): void {
  const canvas = getCanvas();
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const scale = fitToScreen(canvas, PREVIEW_SCALE);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!previewAnim) return;

  ctx.imageSmoothingEnabled = false;
  const glowing = isGlowing();
  // (what glows here is not light in the world: at night it would be drawn there a second time)
  setGlowing(false);
  ctx.save();
  try {
    ctx.translate(Math.round(canvas.width / 2), Math.round(canvas.height / 2));
    ctx.scale(scale, scale);
    drawCharacter(ctx, dt);
  } finally {
    ctx.restore();
    setGlowing(glowing);
  }
}

function tick(now: number): void {
  if (!isSheetOpen() || !previewSubject) {
    stopStatPreview();
    return;
  }
  const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
  lastFrameTime = now;

  let key: any;
  let spriteData: any;
  if (previewSubject.kind === "self") {
    spriteData = currentSpriteData();
    key = spriteData;
  } else {
    const target = findPlayer(previewSubject.id);
    const live = target?.layeredAnimation ?? null;
    key = live;
    spriteData = live ? templatesFromLiveAnim(live) : null;
  }

  if (!key || !spriteData) {
    previewAnim = null;
    previewKey = null;
  } else if (key !== previewKey && !buildInFlight) {
    previewAnim = null;
    buildInFlight = true;
    void rebuild(spriteData, key);
  } else if (previewAnim) {
    updateLayeredAnimation(previewAnim, dt);
  }

  drawPreview(dt);
  rafId = requestAnimationFrame(tick);
}

export function startStatPreview(inspectedId: string): void {
  previewSubject = String(inspectedId) === String(cachedPlayerId)
    ? { kind: "self" }
    : { kind: "other", id: String(inspectedId) };
  dropLook(wearer);
  wearer = {};
  if (rafId !== null) {
    previewAnim = null;
    previewKey = null;
    buildToken++;
    return;
  }
  previewAnim = null;
  previewKey = null;
  buildInFlight = false;
  buildToken++;
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(tick);
}

export function stopStatPreview(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  buildToken++;
  previewAnim = null;
  previewKey = null;
  previewSubject = null;
  const canvas = getCanvas();
  if (canvas) {
    canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
  }
}

const SPRITE_FIELDS = [
  "bodySprite",
  "headSprite",
  "armorHelmetSprite",
  "armorShoulderguardsSprite",
  "armorNeckSprite",
  "armorHandsSprite",
  "armorChestSprite",
  "armorFeetSprite",
  "armorLegsSprite",
  "armorWeaponSprite",
  "armorOffHandWeaponSprite",
  "armorBeltSprite",
  "armorCapeSprite",
  "armorWristguardsSprite",
] as const;

export function noteSelfSpritesChanged(sprites: any): void {
  if (!sprites) return;
  const cache = Cache.getInstance();
  const me = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId) as any;
  if (!me) return;
  const keyOf = (s: any) => (s == null ? null : (typeof s === "object" ? (s.name ?? JSON.stringify(s)) : s));
  const merged: any = { ...(me.spriteData || {}) };
  let changed = false;
  for (const f of SPRITE_FIELDS) {
    if (f in sprites && keyOf(sprites[f]) !== keyOf(merged[f])) {
      merged[f] = sprites[f] ?? null;
      changed = true;
    }
  }
  if (changed) me.spriteData = merged;
}

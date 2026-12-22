import { drawNpcPlate } from "./npcplate.js";
import { canvasDpr, worldToScreen, worldZoom } from "./worldzoom.js";
import { drawKeyBadge, PLAIN_BADGE } from "./keybadge.js";
import { drawSpeech } from "./chat.js";
import { npcImage, createCachedImage } from "./images.js";
import Cache from "./cache.js";
const cache = Cache.getInstance();
import { getIsLoaded } from "./socket.js";
import { getMarker as getQuestMarker, hasQuestBusiness, formatNpcText } from "./quest.js";
import { getCachedImage } from "./images.js";
import { initializeLayeredAnimation, getVisibleLayersSorted } from "./layeredAnimation.js";
import { getEffectiveTime, isDarkness } from "./ambience.js";
import { queueGlow } from "./glowqueue.js";
import { particleImage } from "./particleimages.js";
import { applyWindVelocity } from "./windphysics.ts";
import { carryByWind, resetWind } from "./particlewind.ts";
import { windGust } from "./windgust.ts";
import { liveWind, liveWeatherType } from "./liveweather.ts";
import { PLAYER_FEET } from "./depthorder.js";
import { walkOf, poseAt, animationOf } from "./npcwalking.ts";
import { serverNowMs } from "./ambience.js";
import { changeLayeredAnimation } from "./layeredAnimation.js";

// Particle object pool to avoid GC pressure
class ParticlePool {
  private pool: any[] = [];
  private poolSize = 2000;

  constructor() {
    // Pre-allocate particles
    for (let i = 0; i < this.poolSize; i++) {
      this.pool.push({
        currentLife: 0,
        lifetime: 0,
        size: 0,
        color: 'white',
        opacity: 1,
        visible: true,
        velocity: { x: 0, y: 0 },
        gravity: { x: 0, y: 0 },
        localposition: { x: 0, y: 0 },
        weather: 'none',
        zIndex: 0
      });
    }
  }

  acquire(): any {
    return this.pool.length > 0 ? this.pool.pop() : this.createNew();
  }

  release(particle: any): void {
    if (this.pool.length < this.poolSize) {
      this.pool.push(particle);
    }
  }

  private createNew(): any {
    return {
      currentLife: 0,
      lifetime: 0,
      size: 0,
      color: 'white',
      opacity: 1,
      visible: true,
      velocity: { x: 0, y: 0 },
      gravity: { x: 0, y: 0 },
      localposition: { x: 0, y: 0 },
      weather: 'none',
      zIndex: 0
    };
  }
}

const particlePool = new ParticlePool();

const particleSpriteCache = new Map<string, ParticleSprite>();
type ParticleSprite = { canvas: HTMLCanvasElement; half: number; blend: GlobalCompositeOperation };

function colorToRgba(color: string, alpha: number): string {
  let r = 255, g = 255, b = 255;
  if (color && color[0] === "#") {
    let hex = color.slice(1);
    if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
    const n = parseInt(hex, 16);
    if (!isNaN(n)) { r = (n >> 16) & 0xff; g = (n >> 8) & 0xff; b = n & 0xff; }
  } else if (color) {
    const probe = document.createElement("canvas").getContext("2d")!;
    probe.fillStyle = color;
    const resolved = probe.fillStyle;
    if (resolved[0] === "#") {
      const n = parseInt(resolved.slice(1), 16);
      r = (n >> 16) & 0xff; g = (n >> 8) & 0xff; b = n & 0xff;
    }
  }
  return `rgba(${r},${g},${b},${alpha})`;
}

function addFeatheredStops(gradient: CanvasGradient, color: string): void {
  gradient.addColorStop(0, colorToRgba(color, 0.55));
  gradient.addColorStop(0.15, colorToRgba(color, 0.4));
  gradient.addColorStop(0.35, colorToRgba(color, 0.2));
  gradient.addColorStop(0.6, colorToRgba(color, 0.07));
  gradient.addColorStop(1, colorToRgba(color, 0));
}

function glowReach(radius: number, glowRadius: number): number {
  return glowRadius > 0 ? glowRadius : Math.max(6, radius * 2);
}

/** A particle's Brightness: how much light the whole particle (core and glow) gives off; 1 = as drawn, 0 = none. */
function particleBrightness(particle: any): number {
  const v = particle?.brightness, n = Number(v);
  return v === null || v === undefined || v === "" || !Number.isFinite(n) ? 1 : Math.max(0, n);
}

/** How a particle is drawn over what is behind it (its Blend): "light" adds its light (a glow, a spark: white over the
 *  snow shows nothing), "normal" lays its colour over it as paint does (smoke, dust: seen on bright ground too). */
function particleBlend(particle: any): "light" | "normal" {
  return particle?.blend === "normal" ? "normal" : "light";
}

function getParticleSprite(color: string, radius: number, glowIntensity: number, glowRadius: number = 0, brightness: number = 1, image: unknown = null, blend: unknown = "light"): ParticleSprite {
  const img = particleImage(image);
  // an image is always drawn as it is
  const normal = !!img || blend === "normal";
  const key = `${color}|${radius}|${glowIntensity}|${glowRadius}|${brightness}|${img ? image : ""}|${normal ? "n" : "l"}`;
  const cached = particleSpriteCache.get(key);
  if (cached) return cached;

  // an image: its half extent (the longer side) takes the place of the dot's radius for the glow and the canvas
  const imgW = img ? Math.max(1, radius * 2) : 0, imgH = img ? Math.max(1, imgW * img.naturalHeight / img.naturalWidth) : 0;
  const body = img ? Math.max(imgW, imgH) / 2 : radius;

  const reach = glowIntensity > 0 ? glowReach(body, glowRadius) : 0;
  const outer = body + reach;
  const sizeCss = Math.ceil(2 * outer) + 2;
  const half = sizeCss / 2;

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, sizeCss);
  canvas.height = Math.max(1, sizeCss);
  const sctx = canvas.getContext("2d")!;
  sctx.globalCompositeOperation = "lighter";

  if (glowIntensity > 0) {
    const halo = sctx.createRadialGradient(half, half, 0, half, half, outer);
    const edge = Math.min(0.95, body / outer);
    halo.addColorStop(0, colorToRgba(color, 0.5));
    halo.addColorStop(edge, colorToRgba(color, 0.32));
    halo.addColorStop(edge + (1 - edge) * 0.35, colorToRgba(color, 0.12));
    halo.addColorStop(edge + (1 - edge) * 0.7, colorToRgba(color, 0.03));
    halo.addColorStop(1, colorToRgba(color, 0));
    sctx.fillStyle = halo;
    const whole = Math.floor(glowIntensity), frac = glowIntensity - whole;
    for (let g = 0; g < whole + (frac > 0 ? 1 : 0); g++) {
      sctx.globalAlpha = g < whole ? 0.5 : frac * 0.5;
      sctx.fillRect(0, 0, sizeCss, sizeCss);
    }
  }

  // The particle itself: its image as it is (pixel art: not smoothed), or the feathered core.
  sctx.globalAlpha = 1;
  if (img) {
    sctx.globalCompositeOperation = "source-over";
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(img, half - imgW / 2, half - imgH / 2, imgW, imgH);
  } else {
    const gradient = sctx.createRadialGradient(half, half, 0, half, half, radius);
    addFeatheredStops(gradient, color);
    sctx.fillStyle = gradient;
    sctx.beginPath();
    sctx.arc(half, half, radius, 0, Math.PI * 2);
    sctx.fill();
  }

  let out = canvas;
  if (brightness !== 1) {
    out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const bctx = out.getContext("2d")!;
    bctx.globalCompositeOperation = "lighter";
    const whole = Math.floor(brightness), frac = brightness - whole;
    for (let b = 0; b < whole + (frac > 0 ? 1 : 0); b++) {
      bctx.globalAlpha = b < whole ? 1 : frac;
      bctx.drawImage(canvas, 0, 0);
    }
  }

  const sprite: ParticleSprite = { canvas: out, half, blend: normal ? "source-over" : "lighter" };
  particleSpriteCache.set(key, sprite);
  return sprite;
}

/** ms: a sprite still loading after this long is given up on, and the NPC is drawn without it. */
const NPC_SPRITE_WAIT_MS = 4000;
/** ms: how long an NPC takes to fade in once its sprite is there. */
const NPC_FADE_IN_MS = 400;

function npcWaitingForSprite(npc: any, now: number): boolean {
  return npc.spriteLoadingSince > 0 && now - npc.spriteLoadingSince < NPC_SPRITE_WAIT_MS;
}

/** How far an NPC has faded in, 0 to 1. The fade starts the first time it is drawn. */
function npcFade(npc: any, now: number): number {
  if (!npc.shownAt) npc.shownAt = now;
  return Math.min(1, Math.max(0, (now - npc.shownAt) / NPC_FADE_IN_MS));
}

/** How far an NPC has faded in, 0 to 1, without starting the fade: for the light its particles cast (lightmap.ts). */
export function npcFadeOf(npc: any, now: number = performance.now()): number {
  if (npcWaitingForSprite(npc, now)) return 0;
  if (!npc?.shownAt) return 1;
  return Math.min(1, Math.max(0, (now - npc.shownAt) / NPC_FADE_IN_MS));
}

/**
 * Whether the NPCs have all come in: none is still waiting for its sprite, and every one drawn has finished fading in.
 * The loading screen waits for this (socket.ts).
 */
export function npcsFadedIn(npcs: any[], now: number = performance.now()): boolean {
  return npcs.every((npc) => {
    if (!npc || npc.hidden || npc.sound_npc) return true;
    if (npcWaitingForSprite(npc, now)) return false;
    return !npc.shownAt || now - npc.shownAt >= NPC_FADE_IN_MS;
  });
}

/** ms: the longest an NPC can take to come in, from its sprite starting to load to the end of its fade. */
export const NPC_LONGEST_ARRIVAL_MS = NPC_SPRITE_WAIT_MS + NPC_FADE_IN_MS;

async function reinitNpcSprite(npc: any) {
  npc.layeredAnimation = null;
  npc.staticImage = null;
  // Only the latest load is kept: an NPC changed in the editor while its last sprite was loading gets the new one.
  const load = (npc.spriteLoad = (npc.spriteLoad || 0) + 1);
  const layers = npc.spriteLayers;
  const loads = (npc.sprite_type === 'animated' && !!layers) || (npc.sprite_type === 'static' && !!layers?.body?.imageUrl);
  npc.spriteLoadingSince = loads ? performance.now() : 0;
  npc.shownAt = 0;
  try {
    if (npc.sprite_type === 'animated' && layers) {
      const anim = await initializeLayeredAnimation(
        layers.mount || null,
        layers.body || null,
        layers.head || null,
        layers.helmet || null,
        layers.shoulderguards || null,
        layers.neck || null,
        layers.hands || null,
        layers.chest || null,
        layers.feet || null,
        layers.legs || null,
        layers.weapon || null,
        `idle_${npc.direction || 'down'}`,
        { armorOffHandWeaponSprite: layers.offHandWeapon || null, armorBeltSprite: layers.belt || null, armorCapeSprite: layers.cape || null, armorWristguardsSprite: layers.wristguards || null }
      );
      if (npc.spriteLoad === load) npc.layeredAnimation = anim;
    } else if (npc.sprite_type === 'static' && layers?.body?.imageUrl) {
      const image = await createCachedImage(layers.body.imageUrl);
      if (npc.spriteLoad === load) npc.staticImage = image;
    }
  } catch (e) {
    console.error("Error loading NPC sprite:", e);
  } finally {
    if (npc.spriteLoad === load) npc.spriteLoadingSince = 0;
  }
}

const questAvailableImg = getCachedImage("/img/ui/ui-quest-available.png");
const questCompleteImg = getCachedImage("/img/ui/ui-quest-complete.png");
const questArtFailed = new Set<string>();
for (const img of [questAvailableImg, questCompleteImg]) {
  img.addEventListener("error", () => questArtFailed.add(img.src));
}

// Greyscale variants, rendered once the source art loads and then cached.
const greyMarkerCache = new Map<string, HTMLCanvasElement>();

function greyCopy(img: HTMLImageElement): HTMLCanvasElement | null {
  if (!img.complete || !img.naturalWidth) return null;
  const key = img.src;
  const cached = greyMarkerCache.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.filter = "grayscale(1)";
  ctx.drawImage(img, 0, 0);
  greyMarkerCache.set(key, canvas);
  return canvas;
}

function markerLoaded(img: HTMLImageElement): boolean {
  return img.complete && img.naturalWidth > 0 && !questArtFailed.has(img.src);
}

function markerSpriteFor(marker: string | null): HTMLImageElement | HTMLCanvasElement | null {
  if (marker === "available") {
    return markerLoaded(questAvailableImg) ? questAvailableImg : null;
  }
  if (marker === "ready") {
    return markerLoaded(questCompleteImg) ? questCompleteImg : null;
  }
  if (marker === "in_progress") {
    return greyCopy(questCompleteImg);
  }
  if (marker === "available_future") {
    return greyCopy(questAvailableImg);
  }
  return null;
}

function markerGlyphFor(marker: string | null): { text: string; color: string } | null {
  if (marker === "available" || marker === "available_future") {
    return { text: "!", color: marker === "available" ? "#ffd100" : "#9d9d9d" };
  }
  if (marker === "in_progress" || marker === "ready") {
    return { text: "?", color: marker === "ready" ? "#ffd100" : "#9d9d9d" };
  }
  return null;
}

export function gossipLinesOf(npc: any): string[] {
  const raw = typeof npc?.gossip === "string" ? npc.gossip : "";
  return raw.split("\n").map((s: string) => s.trim()).filter(Boolean);
}

function gossipDurationMs(line: string): number {
  // Snappier than player chat: short lines clear fast, long ones get room.
  return 2500 + line.length * 45;
}

export function hasNpcGossip(npcId: number): boolean {
  const npc = (cache.npcs || []).find((n: any) => Number(n.id) === Number(npcId));
  return gossipLinesOf(npc).length > 0;
}

export function tickNpcGossip(npc: any, now: number = performance.now()): void {
  const lines = gossipLinesOf(npc);
  if (!npc || lines.length === 0) return;
  if ((npc as any).gossipActive !== true) return;
  if ((npc as any).gossipUntil !== undefined && now < (npc as any).gossipUntil) return;
  // The line has had its time: it clears. The next line waits for the next talk (gossipIndex is kept for it).
  (npc as any).gossipActive = false;
  (npc as any).gossipUntil = undefined;
  npc.dialog = (npc as any).gossipReturnTo ?? "";
  (npc as any).gossipReturnTo = undefined;
}

export function advanceNpcGossip(npcId: number): boolean {
  const npc = (cache.npcs || []).find((n: any) => Number(n.id) === Number(npcId));
  const lines = gossipLinesOf(npc);
  if (!npc || lines.length === 0) return false;
  // Remember what to restore when the line clears (not again while one is showing: that is a line, not what it had).
  if ((npc as any).gossipActive !== true) (npc as any).gossipReturnTo = npc.dialog;
  // Each talk says the line after the last one said, back to the first after the last.
  const last = Number((npc as any).gossipIndex);
  const next = Number.isInteger(last) && last >= 0 && last + 1 < lines.length ? last + 1 : 0;
  (npc as any).gossipActive = true;
  (npc as any).gossipIndex = next;
  npc.dialog = lines[next];
  (npc as any).gossipUntil = performance.now() + gossipDurationMs(lines[next]);
  return true;
}

export function sellsThings(data: any): boolean {
  return data?.vendor === true || (Array.isArray(data?.vendor_items) && data.vendor_items.length > 0);
}

/** Whether an NPC, as the game or the NPC editor sends it, teaches a profession. */
export function trainsPlayers(data: any): boolean {
  return data?.trainer === true || !!data?.trainer_profession;
}

function createNPC(data: any) {
  const npc: NPC = {
    id: data.id,
    name: data.name || "",
    subname: data.subname || "",
    dialog: data.dialog || "",
    gossip: data.gossip ?? null,
    // Whether it sells things: a vendor can be talked to, though it has nothing to say.
    vendor: sellsThings(data),
    // Whether it keeps an inn: an innkeeper can be talked to as well.
    innkeeper: data?.innkeeper === true,
    // Whether it runs an auction house.
    auctioneer: data?.auctioneer === true,
    // Whether it teaches a profession.
    trainer: trainsPlayers(data),
    // A sound NPC: not drawn, not talked to, heard within its radius (npcsounds.ts).
    sound_npc: data?.sound_npc === true,
    sound: data?.sound ?? null,
    sound_radius: Number(data?.sound_radius) || 0,
    hidden: data?.hidden ?? false,
    direction: data.location?.direction || "down",
    sprite_type: data.sprite_type || 'none',
    spriteLayers: data.spriteLayers || null,
    layeredAnimation: null,
    staticImage: null,
    position: {
      x: data.location.x,
      y: data.location.y,
    },
    // A path it walks, and where on it the server last said it stands (npcwalking.ts).
    walk: walkOf(data.walk),
    walkAnchor: data.walkAnchor ?? null,
    particles: data.particles || [],
    dialogue: function (this: typeof npc, context: CanvasRenderingContext2D) {
      // Nothing of it shows before its sprite does (show below).
      if (npcWaitingForSprite(this, performance.now())) return;
      // Drawn as a player's chat is (chat.ts drawSpeech), at the same height over the head.
      const text = formatNpcText(this.dialog);
      if (text) drawSpeech(context, text, this.position.x + ((this as any).layeredAnimation ? 0 : 16), this.position.y - 20);
    },
    show: function (this: typeof npc, context: CanvasRenderingContext2D) {
      if (!context || this.hidden || this.sound_npc) return;
      const now = performance.now();
      if (npcWaitingForSprite(this, now)) return;
      // Drawn this much while it fades in; everything below is, name and quest marker too.
      context.globalAlpha = npcFade(this, now);

      if (this.layeredAnimation) {
        // The shadow at its feet, as a player's (player.ts show()): an animated NPC is drawn about its position as they
        // are. None in a thunderstorm, as theirs.
        if (liveWeatherType() !== "thunderstorm") {
          context.save();
          context.beginPath();
          context.ellipse(this.position.x, this.position.y + PLAYER_FEET, 15, 5, 0, 0, Math.PI * 2);
          context.fillStyle = "rgba(0, 0, 0, 0.35)";
          context.fill();
          context.restore();
        }
        const layers = getVisibleLayersSorted(this.layeredAnimation);
        context.save();
        context.imageSmoothingEnabled = false;
        for (const layer of layers) {
          if (!layer.frames.length) continue;
          const frame = layer.frames[layer.currentFrame];
          if (!frame?.imageElement?.complete || !frame.imageElement.naturalWidth) continue;
          const ox = frame.offset?.x || 0;
          const oy = frame.offset?.y || 0;
          context.drawImage(
            frame.imageElement,
            Math.round(this.position.x - frame.width / 2 + ox),
            Math.round(this.position.y - frame.height / 2 + oy),
            frame.width,
            frame.height
          );
        }
        context.restore();
      } else if ((this as any).staticImage?.complete && (this as any).staticImage.naturalWidth > 0) {
        const img = (this as any).staticImage as HTMLImageElement;
        context.drawImage(
          img,
          Math.round(this.position.x - img.width / 2),
          Math.round(this.position.y - img.height / 2)
        );
      } else if (npcImage) {
        context.drawImage(npcImage, this.position.x, this.position.y, npcImage.width, npcImage.height);
      } else {
        context.globalAlpha = 1;
        return;
      }

      // Where the plate reaches is kept, so it sorts with the NPC behind whatever covers it (renderer.ts collectOccluders), as a player's does.
      const plateX = (this as any).layeredAnimation ? 0 : 16;
      const reach = drawNpcPlate(context, this, this.position.x + plateX, this.position.y + 44);
      // Plus the margin a player's has for the text stroke and shadow (player.ts).
      (this as any).nameplate = reach ? { left: reach.half - plateX + 2, right: reach.half + plateX + 2, bottom: 44 + reach.below + 2 } : null;

      const marker = getQuestMarker((this as any).id);
      const markerOffsetX = (this as any).layeredAnimation ? 0 : 16;
      const markerX = this.position.x + markerOffsetX;
      // Gentle bob so quest markers catch the eye.
      const markerY = this.position.y - 46 + Math.round(Math.sin(performance.now() * 0.0025) * 3);
      const markerSprite = markerSpriteFor(marker);
      if (markerSprite) {
        const size = 30;
        context.drawImage(
          markerSprite,
          Math.round(markerX - size / 2),
          Math.round(markerY - size / 2),
          size,
          size
        );
      } else {
        const glyph = markerGlyphFor(marker);
        if (glyph) {
          context.save();
          context.font = "bold 20px 'Comic Relief'";
          context.textAlign = "center";
          context.shadowColor = "black";
          context.shadowBlur = 3;
          context.shadowOffsetX = 0;
          context.strokeStyle = "black";
          context.fillStyle = glyph.color;
          context.strokeText(glyph.text, markerX, markerY);
          context.fillText(glyph.text, markerX, markerY);
          context.restore();
        }
      }
      context.globalAlpha = 1;
    },
    updateParticle: async (particle: Particle, npc: any, context: CanvasRenderingContext2D, deltaTime: number) => {
      // Its particles wait for its sprite too, and fade in with it (show above).
      const shownNow = performance.now();
      if (npcWaitingForSprite(npc, shownNow)) return;
      const fade = npcFade(npc, shownNow);

      if (!npc.particleArrays) {
        npc.particleArrays = {};
        npc.lastEmitTime = {};
      }

      // Check if particle should be visible based on time (using server time); in "darkness" weather it always is
      if ((particle as any).affected_by_time && (particle as any).time_on && (particle as any).time_off && !isDarkness()) {
        const serverTimeObj = getEffectiveTime();
        const currentTimeMinutes = serverTimeObj.hours * 60 + serverTimeObj.minutes;

        const timeOnParts = ((particle as any).time_on as string).split(':');
        const timeOffParts = ((particle as any).time_off as string).split(':');
        const timeOnMinutes = parseInt(timeOnParts[0]) * 60 + parseInt(timeOnParts[1]);
        const timeOffMinutes = parseInt(timeOffParts[0]) * 60 + parseInt(timeOffParts[1]);

        // Check if particle is visible based on time window
        const isVisible = timeOnMinutes < timeOffMinutes
          ? currentTimeMinutes >= timeOnMinutes && currentTimeMinutes < timeOffMinutes
          : timeOnMinutes > timeOffMinutes
            ? currentTimeMinutes >= timeOnMinutes || currentTimeMinutes < timeOffMinutes
            : true;

        // Skip particle emission if not visible based on time window
        if (!isVisible) {
          return;
        }
      } else if (!particle.visible) {
        // If not affected by time, check the visible flag
        return;
      }
      // shown this frame (its time window or visible flag): lightmap.ts lets it light the ground round the npc
      (npc.particlesLitAt ??= {})[particle.name || ''] = performance.now();

      // Static light: one steady light at the particle's position (no emission, lifetime, movement or spread)
      if ((particle as any).static_light) {
        const key = particle.name || '';
        const emitted = npc.particleArrays[key];
        if (emitted?.length) { for (const p of emitted) particlePool.release(p); emitted.length = 0; }
        const sprite = getParticleSprite(particle.color || "white", (particle.size || 5) / 2, particle.glow_intensity || 0, Number((particle as any).glow_radius) || 0, particleBrightness(particle), particle.image, particle.blend);
        const sx =npc.position.x + 16 + Number(particle.localposition?.x || 0);
        const sy = npc.position.y + 24 + Number(particle.localposition?.y || 0);
        context.globalCompositeOperation = sprite.blend;
        context.globalAlpha = (particle.opacity ?? 1) * fade;
        context.drawImage(sprite.canvas, sx - sprite.half, sy - sprite.half, sprite.half * 2, sprite.half * 2);
        if ((particle.glow_intensity || 0) > 0) queueGlow(context.getTransform(), sprite.canvas, sx - sprite.half, sy - sprite.half, sprite.half * 2, sprite.half * 2, (particle.opacity ?? 1) * fade);
        context.globalCompositeOperation = 'source-over';
        context.globalAlpha = 1;
        return;
      }

      const emitInterval = (particle.interval || 1) / 60 * 1000; // Frame-rate independent: convert 60 FPS frame interval to milliseconds

      const clampedDelta = Math.min(deltaTime, 0.01667);

      if (npc.lastEmitTime[particle.name || ''] === undefined) {
        npc.lastEmitTime[particle.name || ''] = 0;
      }

      if (!npc.particleArrays[particle.name || '']) {
        npc.particleArrays[particle.name || ''] = [];
      }

      const particleArray = npc.particleArrays[particle.name || ''];
      npc.lastEmitTime[particle.name || ''] += clampedDelta * 1000;

      while (npc.lastEmitTime[particle.name || ''] >= emitInterval && particleArray.length < (particle.amount || 1)) {
        const randomLifetimeExtension = Math.random() * (particle.staggertime || 0);
        const baseLifetime = particle.lifetime || 1000;
        // Reuse pooled particle object
        const newParticle = particlePool.acquire();
        newParticle.size = particle.size || 5;
        newParticle.color = particle.color || 'white';
        newParticle.opacity = particle.opacity || 1;
        newParticle.visible = true;
        newParticle.lifetime = baseLifetime + randomLifetimeExtension;
        newParticle.currentLife = baseLifetime + randomLifetimeExtension;
        newParticle.zIndex = particle.zIndex || 0;
        newParticle.gravity.x = particle.gravity.x;
        newParticle.gravity.y = particle.gravity.y;
        newParticle.weather = typeof particle.weather === 'object' ? { ...particle.weather } : 'none';
        newParticle.localposition.x = Number(particle.localposition?.x || 0) + (Math.random() < 0.5 ? -1 : 1) * Math.random() * Number(particle.spread.x) * 0.5;
        newParticle.localposition.y = Number(particle.localposition?.y || 0) + (Math.random() < 0.5 ? -1 : 1) * Math.random() * Number(particle.spread.y) * 0.5;
        newParticle.velocity.x = Number(particle.velocity.x || 0);
        newParticle.velocity.y = Number(particle.velocity.y || 0);
        // it catches the wind once out (particlewind.ts), rather than leaving with it
        resetWind(newParticle);

        particleArray.push(newParticle);
        npc.lastEmitTime[particle.name || ''] -= emitInterval;
      }

      const particles = npc.particleArrays[particle.name || ''];
      if (particles.length === 0) {
        context.globalAlpha = 1;
        return;
      }

      // Check if we should render particles based on time window (using server time)
      if ((particle as any).affected_by_time && (particle as any).time_on && (particle as any).time_off && !isDarkness()) {
        const serverTimeObj = getEffectiveTime();
        const currentTimeMinutes = serverTimeObj.hours * 60 + serverTimeObj.minutes;

        const timeOnParts = ((particle as any).time_on as string).split(':');
        const timeOffParts = ((particle as any).time_off as string).split(':');
        const timeOnMinutes = parseInt(timeOnParts[0]) * 60 + parseInt(timeOnParts[1]);
        const timeOffMinutes = parseInt(timeOffParts[0]) * 60 + parseInt(timeOffParts[1]);

        // Check if particle is visible based on time window
        const isVisible = timeOnMinutes < timeOffMinutes
          ? currentTimeMinutes >= timeOnMinutes && currentTimeMinutes < timeOffMinutes
          : timeOnMinutes > timeOffMinutes
            ? currentTimeMinutes >= timeOnMinutes || currentTimeMinutes < timeOffMinutes
            : true;

        // Don't render particles if outside time window
        if (!isVisible) {
          context.globalAlpha = 1;
          return;
        }
      }

      const npcPosX = npc.position.x + 16;
      const npcPosY = npc.position.y + 24;

      // Only apply wind if particle is affected by weather
      let windSpeed = 0;
      let windDirection = null;
      // the wind's gusts, on the slow uneven curve the wind streaks and wind sound follow
      const seconds = performance.now() / 1000;
      const gust = windGust(seconds);
      if (particle.affected_by_weather) {
        // the wind blowing on the map now, not the weather the server copied into the particle when it started
        const wind = liveWind();
        windSpeed = wind.mph;
        windDirection = wind.direction;
      }

      const gravX = particle.gravity.x;
      const gravY = particle.gravity.y;

      // Velocity caps based on base particle velocity, wind can push beyond this
      const maxVelX = Math.abs(particle.velocity.x) || 1;
      const maxVelY = Math.abs(particle.velocity.y) || 1;
      const particleOpacity = particle.opacity;
      const particleColor = particle.color || "white";
      const glowIntensity = particle.glow_intensity || 0;

      context.globalCompositeOperation = 'lighter';
      // Clear any stray shadow state from earlier draws so it can't re-blur the sprite.
      context.shadowColor = 'transparent';
      context.shadowBlur = 0;

      const particleSprite = getParticleSprite(particleColor, (particle.size || 5) / 2, glowIntensity, Number(particle.glow_radius) || 0, particleBrightness(particle), particle.image, particle.blend);
      context.globalCompositeOperation = particleSprite.blend; // a Normal blend or an image is laid over what is behind, not added as light
      // glowing: queued for the light layer to draw again above the ambience (glowqueue.ts)
      const glowMatrix = glowIntensity > 0 ? context.getTransform() : null;

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.currentLife -= clampedDelta * 1000;

        if (p.currentLife <= 0) {
          particles.splice(i, 1);
          particlePool.release(p);
          continue;
        }

        const physDelta = clampedDelta;

        // Apply gravity
        p.velocity.y += gravY * physDelta;
        p.velocity.x += gravX * physDelta;

        // Its own speed, held to the emitted one (the wind carries it on top, below)
        const newVelocity = applyWindVelocity(
          p.velocity.x,
          p.velocity.y,
          0,
          null,
          maxVelX,
          maxVelY
        );
        p.velocity.x = newVelocity.vx;
        p.velocity.y = newVelocity.vy;

        // Always apply velocity to position
        p.localposition.x += p.velocity.x * physDelta;
        p.localposition.y += p.velocity.y * physDelta;
        if (windSpeed > 0) carryByWind(p, windSpeed, windDirection, gust, physDelta, seconds);

        const fadeInDur = p.lifetime * 0.4;
        const fadeOutDur = p.lifetime * 0.4;
        const lifeElapsed = p.lifetime - p.currentLife;
        let alpha;
        if (lifeElapsed < fadeInDur) {
          alpha = (lifeElapsed / fadeInDur) * particleOpacity;
        } else if (p.currentLife < fadeOutDur) {
          alpha = (p.currentLife / fadeOutDur) * particleOpacity;
        } else {
          alpha = particleOpacity;
        }
        alpha *= fade;

        context.globalAlpha = alpha;
        // the light map draws glowing particles again above the ambience overlay (lightmap.ts), at this fade
        p.glowAlpha = alpha;

        const cx = npcPosX + p.localposition.x;
        const cy = npcPosY + p.localposition.y;
        context.drawImage(
          particleSprite.canvas,
          cx - particleSprite.half,
          cy - particleSprite.half,
          particleSprite.half * 2,
          particleSprite.half * 2
        );
        if (glowMatrix) queueGlow(glowMatrix, particleSprite.canvas, cx - particleSprite.half, cy - particleSprite.half, particleSprite.half * 2, particleSprite.half * 2, alpha);
      }

      // Reset blend mode
      context.globalCompositeOperation = 'source-over';

      context.globalAlpha = 1;
    }
  };

  cache.npcs.push(npc);

  // (a cutscene waits for its actors' sprites: cutscene.ts)
  (npc as any).spriteReady = reinitNpcSprite(npc);

  (async function () {
    try {
      getIsLoaded();
      new Function(
        "with(this) { " + decodeURIComponent(data.script) + " }"
      ).call(npc);
    } catch (e) {
      console.error("Error initializing NPC:", e);
    }
  }).call(npc);

  return npc as any;
}

/** Puts an NPC that walks a path where it is now, facing the way it goes, in its walk or stand pose. */
export function stepNpcWalk(npc: any): void {
  if (!npc?.walk) return;
  const pose = poseAt(npc.walk, npc.walkAnchor, serverNowMs());
  npc.position.x = pose.x;
  npc.position.y = pose.y;
  npc.direction = pose.direction;
  const anim = npc.layeredAnimation;
  if (anim && anim.currentAnimationName !== animationOf(pose)) void changeLayeredAnimation(anim, animationOf(pose));
}

function deleteNPC(npc: any) {
  // Remove from cache
  const idx = cache.npcs.findIndex((n: any) => n.id === npc.id);
  if (idx >= 0) {
    cache.npcs.splice(idx, 1);
  }
}

export function renderNpcInteractBadge(
  ctx: CanvasRenderingContext2D,
  cameraX: number,
  cameraY: number,
  canvasWidth: number,
  canvasHeight: number,
  npcId: number | null,
): void {
  if (npcId === null || npcId === undefined) return;
  if (window.matchMedia("(hover: none) and (pointer: coarse)").matches) return;
  const npc = (cache.npcs || []).find((n: any) => Number(n.id) === Number(npcId));
  if (!npc || npc.hidden || npc.sound_npc) return;
  // Interactable only with gossip to share, quest business, or things to sell.
  if (!hasQuestBusiness(npcId) && !hasNpcGossip(npcId) && !npc.vendor && !npc.innkeeper && !npc.auctioneer && !npc.trainer) return;
  const nx = Number(npc.position?.x);
  const ny = Number(npc.position?.y);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;

  const dpr = canvasDpr();
  const at = worldToScreen(nx, ny + 12);
  drawKeyBadge(ctx, at.x * dpr, at.y * dpr, "interact", dpr * worldZoom(), PLAIN_BADGE);
}

export { createNPC, reinitNpcSprite, particlePool, getParticleSprite, particleBrightness, particleBlend, glowReach, deleteNPC };
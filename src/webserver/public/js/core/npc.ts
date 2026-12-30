import { flickerAt, hoverAt, swayOf } from "./particlelife.js";
import { drawParticle, drawSprite, getParticleSprite, haloReach, ovalOf, particleBrightness, particlePool, particleSprites } from "./particlesprites.js";
import { fliesFree, seenAt, setOff, slow } from "./particlemotion.js";
import { drawUnderFeet } from "./npcplate.js";
import { drawSign } from "./overheadplate.js";
import { headIn, topOver } from "./overheadplate.js";
import { spriteArtTop } from "./targetmarker.js";
import { canvasDpr, snapWorld, worldToScreen, worldZoom } from "./worldzoom.js";
import { drawKeyBadge, PLAIN_BADGE } from "./keybadge.js";
import { drawSpeech } from "./chat.js";
import { npcImage, createCachedImage } from "./images.js";
import Cache from "./cache.js";
const cache = Cache.getInstance();
import { getIsLoaded } from "./socket.js";
import { grayCopy } from "./graycopy.js";
import { getMarker as getQuestMarker, hasQuestBusiness, formatNpcText } from "./quest.js";
import { getCachedImage } from "./images.js";
import { initializeLayeredAnimation, getVisibleLayersSorted } from "./layeredAnimation.js";
import { getEffectiveTime, isDarkness } from "./ambience.js";
import { queueSprite } from "./glowqueue.js";
import { nearSpriteView, restUnlessNear, restedStep, type Rest } from "./particlerest.js";
import { applyWindVelocity } from "./windphysics.ts";
import { carryByWind, resetWind } from "./particlewind.ts";
import { windGust } from "./windgust.ts";
import { liveWind } from "./liveweather.ts";
import { startWithin } from "./particlespread.ts";
import { PLAYER_FEET } from "./depthorder.js";
import { UNDER_FEET } from "./namesize.js";
import { walkOf, poseAt, animationOf, isAway } from "./npcwalking.ts";
import { serverNowMs } from "./ambience.js";
import { changeLayeredAnimation } from "./layeredAnimation.js";
import { drawCharacterShadow, figureOf } from "./charactershadow.js";
import { drawBody, type BodyPart } from "./bodylook.js";
import { hoverLook } from "./hoverlight.js";

/** Where its middle is from its spot, in the world: the plain picture alone is drawn from its corner. */
const middleOfNpc = (npc: any): number => (npc.layeredAnimation || npc.staticImage?.naturalWidth > 0 ? 0 : 16);
/** From its spot up to the top of its head. */
function headOfNpc(npc: any): number {
  if (npc.layeredAnimation) return topOver(npc, headIn(npc.layeredAnimation.layers) || null, 1);
  const own = npc.staticImage?.naturalWidth > 0, top = spriteArtTop(null, own ? npc.staticImage : npcImage, own ? 0 : (npcImage?.height ?? 0) / 2);
  return top === null ? 0 : -top;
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
  const canvas = grayCopy(img, img.naturalWidth, img.naturalHeight);
  if (canvas) greyMarkerCache.set(key, canvas);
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
    // On another map now, where its path took it (stepNpcWalk): nothing of it is here.
    away: false,
    isHidden: data?.hidden ?? false,
    // Not shown: hidden, or away.
    get hidden(): boolean { return !!(this.isHidden || this.away); },
    set hidden(hidden: boolean) { this.isHidden = hidden; },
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
    walk: walkOf(data.walk, data.map),
    walkAnchor: data.walkAnchor ?? null,
    particles: data.particles || [],
    dialogue: function (this: typeof npc, context: CanvasRenderingContext2D) {
      // Nothing of it shows before its sprite does (show below).
      if (npcWaitingForSprite(this, performance.now())) return;
      // Drawn as a player's chat is (chat.ts drawSpeech), right over the head.
      const text = formatNpcText(this.dialog);
      if (text) drawSpeech(context, text, this.position.x + middleOfNpc(this), this.position.y - headOfNpc(this));
    },
    show: function (this: typeof npc, context: CanvasRenderingContext2D) {
      if (!context || this.hidden || this.sound_npc) return;
      const now = performance.now();
      if (npcWaitingForSprite(this, now)) return;
      // Drawn this much while it fades in; everything below is, name and quest marker too.
      context.globalAlpha = npcFade(this, now);
      // All of it from one pixel of the screen, as a player (player.ts show): the name moves with the figure.
      const x = snapWorld(this.position.x), y = snapWorld(this.position.y);
      // The mouse over it lights it (hoverlight.ts): its pictures are then drawn as one body.
      const look = hoverLook(this, null, now), parts: BodyPart[] = [];
      const draw = (image: HTMLImageElement, left: number, top: number, width: number, height: number): void => {
        if (look) parts.push({ image, x: left, y: top, width, height });
        else context.drawImage(image, x + left, y + top, width, height);
      };

      if (this.layeredAnimation) {
        // The shadow at its feet, as a player's (player.ts show()): an animated NPC is drawn about its position as they are.
        const layers = getVisibleLayersSorted(this.layeredAnimation);
        drawCharacterShadow(context, x, y + PLAYER_FEET, undefined, undefined, 1, figureOf(layers, PLAYER_FEET));
        context.save();
        context.imageSmoothingEnabled = false;
        for (const layer of layers) {
          if (!layer.frames.length) continue;
          const frame = layer.frames[layer.currentFrame];
          if (!frame?.imageElement?.complete || !frame.imageElement.naturalWidth) continue;
          const ox = frame.offset?.x || 0;
          const oy = frame.offset?.y || 0;
          draw(frame.imageElement, Math.round(ox - frame.width / 2), Math.round(oy - frame.height / 2), frame.width, frame.height);
        }
        if (look) drawBody(context, this, parts, look, x, y);
        context.restore();
      } else if ((this as any).staticImage?.complete && (this as any).staticImage.naturalWidth > 0) {
        const img = (this as any).staticImage as HTMLImageElement;
        draw(img, Math.round(-img.width / 2), Math.round(-img.height / 2), img.width, img.height);
        if (look) drawBody(context, this, parts, look, x, y);
      } else if (npcImage) {
        draw(npcImage, 0, 0, npcImage.width, npcImage.height);
        if (look) drawBody(context, this, parts, look, x, y);
      } else {
        context.globalAlpha = 1;
        return;
      }

      // Where the plate reaches is kept, so it sorts with the NPC behind whatever covers it (renderer.ts collectOccluders), as a player's does.
      const plateX = middleOfNpc(this);
      // (an animated one stands as a player does; a plain picture reaches further down)
      const plateY = (this as any).layeredAnimation ? PLAYER_FEET + UNDER_FEET : 33;
      drawSign(context, this, y, npcFade(this, now), (on) => {
        const reach = drawUnderFeet(on, this.subname, x + plateX, y + plateY, worldZoom(), this.name);
        // Plus the margin a player's has for the text stroke and shadow (player.ts).
        (this as any).nameplate = reach ? { left: reach.half - plateX + 2, right: reach.half + plateX + 2, bottom: plateY + reach.below + 2 } : null;
        drawQuestMark(this, on, x, y);
      });
      context.globalAlpha = 1;
    },
    updateParticle: (particle: Particle, npc: any, context: CanvasRenderingContext2D, deltaTime: number) => {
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
        const sprite = getParticleSprite(particle.color || "white", (particle.size || 5) / 2, particle.glow_intensity || 0, haloReach(particle), particleBrightness(particle), particle.image, particle.blend, particle.shape, ovalOf(particle));
        const sx =npc.position.x + 16 + Number(particle.localposition?.x || 0);
        const sy = npc.position.y + 24 + Number(particle.localposition?.y || 0) + hoverAt(particle, performance.now() / 1000);
        const shine = (particle.opacity ?? 1) * fade * (particle.flicker ? flickerAt(Number(npc.id) || 0, performance.now() / 1000, particle.flicker).level : 1);
        context.globalCompositeOperation = sprite.blend;
        context.globalAlpha = shine;
        if (shine > 0.003) drawSprite(context, sprite, sx, sy);
        if ((particle.glow_intensity || 0) > 0) queueSprite(context.getTransform(), sprite, sx, sy, shine);
        context.globalCompositeOperation = 'source-over';
        context.globalAlpha = 1;
        return;
      }

      const emitInterval = (particle.interval || 1) / 60 * 1000; // Frame-rate independent: convert 60 FPS frame interval to milliseconds

      const rest: Rest = ((npc.particleRests ??= {})[particle.name || ''] ??= { frames: 0, owed: 0 });
      const clampedDelta = restedStep(rest, Math.min(deltaTime, 0.01667));
      if (clampedDelta === null) return;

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
        const start = startWithin(particle, particleArray[particleArray.length - 1]);
        newParticle.angle = start.angle;
        newParticle.localposition.x = Number(particle.localposition?.x || 0) + start.x;
        newParticle.localposition.y = Number(particle.localposition?.y || 0) + start.y;
        setOff(particle, newParticle, start);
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
      const free = fliesFree(particle);
      const maxVelX = free ? Infinity : Math.abs(particle.velocity.x) || 1;
      const maxVelY = free ? Infinity : Math.abs(particle.velocity.y) || 1;
      const particleOpacity = particle.opacity;
      const glowIntensity = particle.glow_intensity || 0;

      context.globalCompositeOperation = 'lighter';
      // Clear any stray shadow state from earlier draws so it can't re-blur the sprite.
      context.shadowColor = 'transparent';
      context.shadowBlur = 0;

      const spriteOf = particleSprites(particle), hover = hoverAt(particle, seconds);
      const lean = particle.flicker ? flickerAt(Number(npc.id) || 0, seconds, particle.flicker) : null;
      context.globalCompositeOperation = spriteOf().blend; // a Normal blend or an image is laid over what is behind, not added as light
      // glowing: queued for the light layer to draw again above the ambience (glowqueue.ts)
      const glowMatrix = glowIntensity > 0 ? context.getTransform() : null;

      let near = false;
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
        if (free) slow(particle, p, physDelta);

        // Always apply velocity to position
        p.localposition.x += p.velocity.x * physDelta;
        p.localposition.y += p.velocity.y * physDelta;
        if (windSpeed > 0) carryByWind(p, windSpeed, windDirection, gust, physDelta, seconds);

        let alpha = seenAt(particle, p) * particleOpacity;
        alpha *= fade * (lean?.level ?? 1);

        context.globalAlpha = alpha;
        // the light map draws glowing particles again above the ambience overlay (lightmap.ts), at this fade
        p.glowAlpha = alpha;

        const particleSprite = spriteOf(p);
        const cx = npcPosX + p.localposition.x + swayOf(lean, particle.size || 5, p.lifetime, p.currentLife);
        const cy = npcPosY + p.localposition.y + hover;
        near ||= nearSpriteView(cx, cy, particleSprite.half);
        if (alpha > 0.003) drawParticle(context, particle, p, particleSprite, cx, cy, glowMatrix, alpha);
      }
      restUnlessNear(rest, near);

      // Reset blend mode
      context.globalCompositeOperation = 'source-over';

      context.globalAlpha = 1;
    }
  };

  // Where its path has it, before it is first drawn: that may be on another map.
  stepNpcWalk(npc);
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

/** Puts an NPC that walks a path where it is now, facing the way it goes, in its walk or stand pose. `at`: the time of the
 *  frame it is drawn in (frameclock.ts), by performance.now(). */
export function stepNpcWalk(npc: any, at: number = performance.now()): void {
  if (!npc?.walk) return;
  const pose = poseAt(npc.walk, npc.walkAnchor, serverNowMs() - (performance.now() - at), npc.id);
  const away = isAway(pose, (window as any).mapData?.name);
  // Back through a door: it fades in as one that just came.
  if (npc.away && !away) npc.shownAt = 0;
  npc.away = away;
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

export { createNPC, reinitNpcSprite, deleteNPC };

/** The mark of a quest over an NPC's head. */
function drawQuestMark(npc: any, context: CanvasRenderingContext2D, x: number, y: number): void {
  const marker = getQuestMarker(npc.id);
  const markerX = x + middleOfNpc(npc);
  // Gentle bob so quest markers catch the eye.
  const markerY = y - Math.round(headOfNpc(npc)) - 20 + Math.round(Math.sin(performance.now() * 0.0025) * 3);
  const markerSprite = markerSpriteFor(marker);
  if (markerSprite) {
    const size = 30;
    context.drawImage(
      markerSprite,
      markerX - size / 2,
      markerY - size / 2,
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
}

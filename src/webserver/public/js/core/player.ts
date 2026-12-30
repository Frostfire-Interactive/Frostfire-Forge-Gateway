import Cache from "./cache.js";
const cache = Cache.getInstance();
import { cachedPlayerId, setSelfPlayerSpriteLoaded } from "./socket.js";
import { updateFriendsList } from "./friends.js";
import { getCameraX, getCameraY, setCameraX, setCameraY } from "./renderer.js";
import { createPartyUI, createGuildUI, updateGuildMemberOnlineStatus, updatePartyMemberOnlineStatus } from "./ui.js";
import { updateXp } from "./xp.js";
import { drawSpeech } from "./chat.js";
import { drawCastBar } from "./castbar.js";
import { type PlateSays, drawOverheadPlate, headOver, maxHealthOf, partsOfPlayer, plateOver, plateRows, platesLater, drawSign } from "./overheadplate.js";
import { drawHeadEffects, effectsHigh } from "./overheadeffects.js";
import { drawUnderFeet } from "./npcplate.js";
import { snapWorld, unzoomAbout, worldZoom } from "./worldzoom.js";
import { initializeLayeredAnimation, wornExtras } from "./layeredAnimation.js";
import { getVisibleLayersSorted } from "./layeredAnimation.js";
import { bodyNow, bodyOf } from "./bodylook.js";
import { hidesLook } from "./classlooks.js";
import { hoverLook } from "./hoverlight.js";
import { drawSilhouette } from "./silhouette.js";
import { drawLayers } from "./layercanvas.js";
import { NUMBER_FONT, TEXT_FONT } from "./fonts.js";
import { inPartyOf } from "./partytarget.js";
import { sideColor, sideOf } from "./battlestate.js";
import { hasName } from "./names.js";
import { nameAlpha } from "./namefade.js";
import { PLAYER_FEET } from "./depthorder.js";
import { UNDER_PLAYER_FEET } from "./namesize.js";
import { drawCharacterShadow, figureOf } from "./charactershadow.js";
import { carries, drawHand, headUpOf } from "./carry.js";
import { middleOf, scaleBody, sizeOf } from "./playersize.js";
import { isPermanent, withEndTimes } from "./effecttime.js";
import { spellParticles } from "./particleregistry.js";
import { longestStun } from "./stunmark.js";

// A ghost floats: lifted GHOST_FLOAT_BASE px off the ground, bobbing GHOST_FLOAT_BOB px more over GHOST_FLOAT_PERIOD_MS.
const GHOST_FLOAT_BASE = 4;
const GHOST_FLOAT_BOB = 4;
const GHOST_FLOAT_PERIOD_MS = 2400;

/** How high a ghost is drawn now, in px; each ghost bobs out of step with the others (its phase from its id). */
function ghostLift(id: unknown): number {
  let phase = 0;
  for (const ch of String(id ?? "")) phase = (phase * 31 + ch.charCodeAt(0)) % 1000;
  const t = (performance.now() / GHOST_FLOAT_PERIOD_MS + phase / 1000) * Math.PI * 2;
  return GHOST_FLOAT_BASE + GHOST_FLOAT_BOB * (0.5 + 0.5 * Math.sin(t));
}

/** The room the arrow over a target takes (world px). */
const ARROW_ROOM = 18;

async function createPlayer(data: any) {

  if (data.id === cachedPlayerId) {
    // Everyone else is told by UPDATE_ONLINE_STATUS: seeing a player says nothing about the ones out of sight.
    cache.onlinePlayers.add(data.username.toLowerCase());
    updateGuildMemberOnlineStatus(data.username, true);
    updatePartyMemberOnlineStatus(data.username, true);
  }

  let layeredAnimationPromise = null;

  if (data.spriteData && (data.spriteData.bodySprite || data.spriteData.headSprite)) {
    layeredAnimationPromise = initializeLayeredAnimation(
      data.spriteData.mountSprite || null,
      data.spriteData.bodySprite || null,
      data.spriteData.headSprite || null,
      data.spriteData.armorHelmetSprite || null,
      data.spriteData.armorShoulderguardsSprite || null,
      data.spriteData.armorNeckSprite || null,
      data.spriteData.armorHandsSprite || null,
      data.spriteData.armorChestSprite || null,
      data.spriteData.armorFeetSprite || null,
      data.spriteData.armorLegsSprite || null,
      data.spriteData.armorWeaponSprite || null,
      data.spriteData.animationState || 'idle',
      wornExtras(data.spriteData)
    );
  } else if (data.bodySprite && data.headSprite) {

    layeredAnimationPromise = initializeLayeredAnimation(
      data.mountSprite || null,
      data.bodySprite,
      data.headSprite,
      data.armorHelmetSprite || null,
      data.armorShoulderguardsSprite || null,
      data.armorNeckSprite || null,
      data.armorHandsSprite || null,
      data.armorChestSprite || null,
      data.armorFeetSprite || null,
      data.armorLegsSprite || null,
      data.armorWeaponSprite || null,
      data.animationState || 'idle',
      wornExtras(data)
    );
  }

  if (!cache.pendingPlayers) {
    cache.pendingPlayers = new Map();
  }

  const player = {
    id: data.id,
    username: data.username,
    userid: data.userid,
    layeredAnimation: null as null | LayeredAnimation,
    lastDirection: "down" as string,
    friends: data.friends || [],
    spriteData: data.spriteData || null,
    position: {
      x: Math.round(data.location.x),
      y: Math.round(data.location.y),
    },
    serverPosition: {
      x: Math.round(data.location.x),
      y: Math.round(data.location.y),
    },
    renderPosition: {
      x: Math.round(data.location.x),
      y: Math.round(data.location.y),
    },
    lastServerUpdate: 0,
    lastInputTime: 0,
    velocity: { x: 0, y: 0 },
    chat: "",
    isStealth: data.isStealth,
    // An admin walking through walls: the walk is not played ahead here then (renderer.ts stepSelfPrediction).
    isNoclip: !!data.isNoclip,
    isVanished: data.isVanished || false,
    isDead: data.isDead || false,
    isGhost: data.isGhost || false,
    ghostTeleportPending: data.ghostTeleportPending || false,
    combat: !!data.combat,
    // An admin's own size (/zoom), absent for the usual one (playersize.ts).
    bodySize: data.bodySize as number | undefined,
    isAdmin: data.isAdmin,
    isGuest: data.isGuest || false,
    _adminColorHue: Math.floor(Math.random() * 360),
    targeted: false,
    nameplate: null as null | { left: number; right: number; bottom: number },
    /** What the plate over their head says, as of this frame, for those who have one (overheadplate.ts). */
    plate: null as PlateSays | null,
    stats: data.stats,
    typing: false,
    typingTimeout: null as NodeJS.Timeout | null,
    party: data.party || null,
    guild: data.guild || null,
    guild_name: data.guild_name || null,
    mounted: data.mounted || false,
    moving: data.location.moving || false,
    canmove: true,  // Can be set to false when being dragged by an admin
    currency: data.currency || { copper: 0, silver: 0, gold: 0 },
    chatType: "global" as "global" | "party" | "guild" | "whisper",
    damageNumbers: [] as Array<{
      value: number;
      x: number;
      y: number;
      startTime: number;
      isHealing: boolean;
      isCrit: boolean;
      isMiss?: boolean;
      isAbsorb?: boolean;
    }>,
    castingSpell: null as string | null,
    castingStartTime: 0,
    castingDuration: 0,
    castingInterrupted: false,
    castingInterruptedProgress: undefined as number | undefined,
    activeEffects: [] as Array<any>,
    /** From their spot up to the top of what stands over the head, in the world: the plate, the icons of the effects right on it, and,
     *  if asked for, the arrow of a target over those. */
    overHead: function (arrow = true): number {
      const zoom = worldZoom();
      return plateOver(headOver(this), partsOfPlayer(this, this.id === cachedPlayerId), zoom) + effectsHigh(this.shownEffects().length) / zoom + (arrow && this.targeted ? ARROW_ROOM : 0);
    },
    shownEffects: function (): any[] {
      if (!Array.isArray(this.activeEffects) || this.activeEffects.length === 0) return [];
      const now = Date.now();
      // While the player's own character is stunned, the large mark of the stun stands here. The buff bar has them all.
      if (this.id === cachedPlayerId && longestStun(this.activeEffects.filter((e: any) => e.endTime > now), now, null)) return [];
      // Buffs first, then debuffs. Visual-only effects excluded, and what an item gave or never ends: it is in the buff bar.
      return this.activeEffects
        .filter((e: any) => !e.isVisual && e.kind !== "item" && !isPermanent(e) && e.endTime > now)
        .sort((a: any, b: any) => (a.isDebuff ? 1 : 0) - (b.isDebuff ? 1 : 0))
        .slice(0, 10);
    },
    showChat: function (context: CanvasRenderingContext2D) {
      if (this.chat) drawSpeech(context, this.chat, this.renderPosition.x, this.renderPosition.y - this.overHead(), this.chatType === "party" ? "#86b3ff" : "white");
    },
    showDamageNumbers: function (context: CanvasRenderingContext2D) {
      const now = performance.now();
      const duration = 1000;

      this.damageNumbers = this.damageNumbers.filter(
        (dmg) => now - dmg.startTime < duration
      );

      // (over the body, so that the plate over the head stays readable)
      const lower = 42;
      for (const dmg of this.damageNumbers) {
        const elapsed = now - dmg.startTime;
        const progress = elapsed / duration;

        const yOffset = progress * 40;

        const opacity = 1 - progress;

        // Numbers use the hotbar's font; "Miss" stays in the text font.
        const numberFont = dmg.isMiss ? TEXT_FONT : NUMBER_FONT;
        if (dmg.isCrit && !dmg.isHealing) {
          context.font = `bold 28px ${numberFont}`;
        } else {
          context.font = `bold 20px ${numberFont}`;
        }
        context.textAlign = "center";

        // (the colors stay as they are and the whole number fades: the picture of it is then painted once, not every frame)
        const [fill, edge] = dmg.isAbsorb ? ["rgb(180, 220, 255)", "rgb(60, 110, 180)"]
          : dmg.isMiss ? ["rgb(255, 255, 255)", "rgb(100, 100, 100)"]
          : dmg.isHealing ? ["rgb(0, 255, 0)", "rgb(0, 100, 0)"]
          : dmg.isCrit ? ["rgb(255, 215, 0)", "rgb(255, 140, 0)"]
          : ["rgb(255, 0, 0)", "rgb(139, 0, 0)"];
        context.fillStyle = fill!;
        context.strokeStyle = edge!;

        const displayText = dmg.isMiss
          ? "Miss"
          : dmg.isAbsorb
          ? `+${dmg.value}`
          : dmg.isCrit && !dmg.isHealing
          ? `${dmg.value}!`
          : `${dmg.value}`;

        // One size on the screen at any zoom, rising from where it was struck.
        context.save();
        const atX = snapWorld(dmg.x), atY = snapWorld(dmg.y + lower), riseTo = atY - Math.round(yOffset);
        unzoomAbout(context, atX, atY);
        context.globalAlpha = opacity;
        context.lineWidth = 3;
        context.strokeText(displayText, atX, riseTo);
        context.fillText(displayText, atX, riseTo);
        context.restore();
      }

      context.fillStyle = "white";
      context.strokeStyle = "black";
      context.lineWidth = 1;
    },
    /** Forgets a cast whose time is over. Asked every frame of everyone, whether their cast bar is over their head or not. */
    endCast: function (now: number) {
      if (!this.castingSpell) return;
      const elapsed = now - this.castingStartTime;
      if (this.castingInterrupted ? elapsed < 1500 : elapsed < this.castingDuration) return;
      this.castingSpell = null;
      this.castingInterrupted = false;
      this.castingInterruptedProgress = undefined;
    },
    /** The plate over the head with the cast bar on it and the effects over it, for one drawn at (x, y). */
    showPlate: function (context: CanvasRenderingContext2D, x: number, y: number, says: PlateSays) {
      const head = headOver(this), zoom = worldZoom(), over = plateOver(head, says, zoom), now = Date.now();
      context.save();
      drawOverheadPlate(context, x, y, head, zoom, says);
      context.globalAlpha = says.clear;
      // (one's own is over the hotbar)
      if (says.cast) this.showCastbar(context, x, y - over + plateRows(says).cast / zoom);
      drawHeadEffects(context, this.shownEffects().map((effect) => ({
        icon: effect.icon || cache.spells?.[effect.spell]?.spriteUrl, bad: effect.isDebuff === true, stacks: effect.stacks, leftMs: effect.endTime - now,
      })), x, y - over);
      context.restore();
    },
    showCastbar: function (context: CanvasRenderingContext2D, x: number, top: number) {
      if (!this.castingSpell) return;

      const now = performance.now();
      const elapsed = now - this.castingStartTime;

      let progress;
      if (this.castingInterrupted) {
        if (this.castingSpell === "Failed") {
          progress = 1.0;
        } else {
          progress = Math.max(this.castingInterruptedProgress || 0, 0.15);
        }
      } else {
        progress = Math.min(elapsed / this.castingDuration, 1);
      }

      drawCastBar(context, x, top, worldZoom(), this.castingSpell, progress,
        this.castingInterrupted ? (this.castingSpell === "Failed" ? "failed" : "interrupted") : "casting", this.castingInterrupted ? null : this.castingDuration - elapsed);
    },
    /** Draws their figure at (x, y) over what covers them, which is all there is on `context` (silhouette.ts). */
    showCovered: function (context: CanvasRenderingContext2D, x: number, y: number) {
      const at = this.renderPosition;
      this.walksAt = at;
      this.renderPosition = { x: snapWorld(x), y: snapWorld(y) };
      try {
        this.renderAnimation(context, true);
      } finally {
        this.renderPosition = at;
        this.walksAt = null;
      }
    },
    renderAnimation: function (context: CanvasRenderingContext2D, covered = false) {

      if (!this.layeredAnimation) {
        return;
      }

      context.save();
      scaleBody(context, this, this.renderPosition.x, this.renderPosition.y);
      this.renderLayeredAnimation(context, covered);
      context.restore();
    },
    /** How buffs, and the mouse over them, change the character's own look now, or null. */
    bodyLook: function () {
      return hoverLook(this, bodyNow(this, hidesLook(this) ? null : bodyOf(this.activeEffects)));
    },
    /** `covered`: only their figure, over what covers them. */
    renderLayeredAnimation: function (context: CanvasRenderingContext2D, covered = false) {
      if (!this.layeredAnimation) return;

      const layers = getVisibleLayersSorted(this.layeredAnimation);
      if (layers.length === 0) return;

      context.save();

      context.imageSmoothingEnabled = false;

      const ghostPulse = this.isGhost ? 0.5 + 0.5 * Math.sin(performance.now() * 0.004) : 0;
      const ghostTint = !!this.isGhost;
      // A ghost floats: drawn lifted off the ground, bobbing up and down (its shadow stays on the ground, show()).
      const lift = this.isGhost ? ghostLift(this.id) : 0;
      // Dragged by an admin: hung by the head, swinging about the hand, or squashed where they were dropped (carry.ts).
      const carry = carries.pose(this.id, (this.walksAt ?? this.renderPosition).x, (this.walksAt ?? this.renderPosition).y, performance.now());
      if (carry) {
        const { x, y } = this.renderPosition;
        const pin = carry.lift > 0 ? y - headUpOf(this.layeredAnimation.layers?.head) : y + PLAYER_FEET;
        context.translate(x, pin - carry.lift);
        context.rotate(carry.angle);
        context.scale(carry.wide, carry.tall);
        context.translate(-x, -pin);
      }
      if (covered) {
        drawSilhouette(context, layers, this.renderPosition.x, this.renderPosition.y);
        context.restore();
        return;
      }
      if (this.isStealth || this.isVanished) {
        context.globalAlpha = 0.5;
      } else if (ghostTint) {
        context.globalAlpha = 0.45 + 0.2 * ghostPulse;
      }

      if (ghostTint) {
        // Tight pulsing outline follows the sprite silhouette.
        context.shadowColor = "rgba(140, 200, 255, 0.95)";
        context.shadowBlur = 6 + 4 * ghostPulse;
      }

      drawLayers(context, layers, this.renderPosition.x, this.renderPosition.y, { ghostTint, lift, body: this.bodyLook(), host: this });

      context.restore();
      // The hand over their head.
      if (carry && carry.hand > 0) drawHand(context, this.renderPosition.x, this.renderPosition.y - headUpOf(this.layeredAnimation.layers?.head) - carry.handLift, carry);
    },
    /** Draws their figure once more, for their reflection; `turned`: its layers seen from the other side. */
    renderAgain: function (context: CanvasRenderingContext2D, turned: any[] | null) {
      const layers = turned ?? (this.layeredAnimation && getVisibleLayersSorted(this.layeredAnimation));
      if (!layers) return;
      const x = snapWorld(this.renderPosition.x), y = snapWorld(this.renderPosition.y);
      context.save();
      scaleBody(context, this, x, y);
      context.imageSmoothingEnabled = false;
      drawLayers(context, layers, x, y, { body: this.bodyLook(), host: this, still: true });
      context.restore();
    },
    /** Where they are while they are drawn, not put on a pixel. */
    walksAt: null as null | { x: number; y: number },
    /** Draws them, all of it (figure, shadow, name, bars) from one place on a whole pixel of the screen: each rounded by
     *  itself, they stepped at different moments and the name shook under the player. */
    show: function (context: CanvasRenderingContext2D, currentPlayer?: any) {
      const at = this.renderPosition;
      this.walksAt = at;
      this.renderPosition = { x: snapWorld(at.x), y: snapWorld(at.y) };
      try {
        this.drawAll(context, currentPlayer);
      } finally {
        this.renderPosition = at;
        this.walksAt = null;
      }
    },
    drawAll: function (context: CanvasRenderingContext2D, currentPlayer?: any) {

      // A floating ghost's shadow is smaller and fainter the higher it is.
      const height = this.isGhost ? ghostLift(this.id) / (GHOST_FLOAT_BASE + GHOST_FLOAT_BOB) : Math.min(1, carries.height(this.id, performance.now()) / 30);
      const size = sizeOf(this);
      drawCharacterShadow(context, this.renderPosition.x, this.renderPosition.y + 16, 15 * size * (1 - 0.3 * height), 5 * size * (1 - 0.3 * height), (1 - 0.5 * height) * (1 - (this.bodyLook()?.clear ?? 0)),
        this.layeredAnimation && !this.isGhost ? figureOf(getVisibleLayersSorted(this.layeredAnimation), 16 - middleOf(this, 0), size) : []);

      context.globalAlpha = 1;
      context.font = "14px 'Comic Relief'";

      if (this.isStealth) {
        context.fillStyle = "rgba(97, 168, 255, 1)";
      } else {
        context.fillStyle = "white";
      }

      context.textAlign = "center";

      if (!currentPlayer) {
        this.nameplate = null;
        return;
      }

      let nameColor: string | undefined;

      const isCurrent = this.id === currentPlayer?.id;
      const isVisible = !this.isStealth;

      if (this.isAdmin && isVisible) {

        nameColor = "#ff2252ff";
      }

      if (isCurrent && isVisible && !this.isAdmin) {
        nameColor = "#ffe561";
      } else if (this.isStealth) {
        nameColor = "rgba(97, 168, 255, 1)";
      } else if (this.isGhost) {
        nameColor = "#9fd0ff";
      } else if (!nameColor) {
        if (inPartyOf(currentPlayer, this.username)) {
          nameColor = "#00ff88ff";
        } else if (sideOf(this.username) !== null) {
          nameColor = sideColor(sideOf(this.username));
        } else if (hasName(currentPlayer.friends, this.username)) {
          nameColor = "#00b7ffff";
        } else {
          nameColor = "#FFFFFF";
        }
      }

      context.fillStyle = nameColor;

      context.shadowColor = "black";
      context.shadowBlur = 2;
      context.shadowOffsetX = 0;
      context.strokeStyle = "black";

      const isGuest = this?.isGuest;
      if (isGuest) {
        data.username = "Guest";
      } else {
        const u = data?.username;
        if (!u) {

          document.cookie.split(";").forEach(function(c) {
            document.cookie = c.trim().split("=")[0] + "=;expires=Thu, 01 Jan 1970 00:00:00 GMT";
          });

          sessionStorage.clear();

          window.location.href = "/";
        } else {
          data.username = data.username.charAt(0).toUpperCase() + data.username.slice(1);
        }
      }

      const shownName = isGuest ? "Guest" : `${this.username.charAt(0).toUpperCase()}${this.username.slice(1)}`;

      const says: PlateSays = {
        ...partsOfPlayer(this, isCurrent), name: shownName, color: nameColor!, clear: nameAlpha(this, isCurrent || this.targeted),
        level: this.stats?.level, ownLevel: isCurrent ? undefined : Number(currentPlayer.stats?.level) || 0, health: this.stats?.health, most: maxHealthOf(this), shield: Number(this.stats?.absorbtion) || 0,
      };
      const { x: spotX, y: spotY } = this.renderPosition;
      platesLater(this, spotY, (on) => this.showPlate(on, spotX, spotY, says), isCurrent, !!this.targeted);

      // The guild under the feet.
      const under = PLAYER_FEET + UNDER_PLAYER_FEET;
      if (!this.guild_name) this.nameplate = null;
      else drawSign(context, this, spotY, says.clear, (on) => {
        const reach = drawUnderFeet(on, this.guild_name, spotX, spotY + under, worldZoom());
        this.nameplate = reach ? { left: reach.half + 2, right: reach.half + 2, bottom: under + reach.below + 2 } : null;
      }, isCurrent);

      context.shadowColor = "transparent";
      context.shadowBlur = 0;

      this.renderAnimation(context);
    },
  };

  if (!cache.pendingPlayers) {
    cache.pendingPlayers = new Map();
  }
  cache.pendingPlayers.set(player.id, player);

  if (layeredAnimationPromise) {
    const anim = await layeredAnimationPromise;
    // Don't overwrite if SPRITE_SHEET_ANIMATION already set a richer animation (e.g. with armor)
    if (!player.layeredAnimation) {
      player.layeredAnimation = anim;
    }

    // Wait for all animation frames to actually load before showing player
    await new Promise<void>((resolve) => {
      const checkFramesLoaded = () => {
        const layers = Object.values(player.layeredAnimation!.layers).filter(l => l !== null);
        const allFramesLoaded = layers.every(layer => {
          if (!layer || !layer.frames || layer.frames.length === 0) return true;
          return layer.frames.every(frame => {
            if (!frame || !frame.imageElement) return false;
            return frame.imageElement.complete && frame.imageElement.naturalWidth > 0;
          });
        });

        if (allFramesLoaded) {
          resolve();
        } else {
          requestAnimationFrame(checkFramesLoaded);
        }
      };
      checkFramesLoaded();
    });
  }

  cache.players.add(player);

  if (cache.pendingPlayers) {
    cache.pendingPlayers.delete(player.id);
  }

  if (!Array.isArray(player.activeEffects) || player.activeEffects.length === 0) {
    const pendingList = cache.pendingEffects?.get(player.id);
    if (pendingList && pendingList.length > 0) {
      player.activeEffects = pendingList;
      player.isVanished = pendingList.some((e: any) => e.id?.startsWith && e.id.startsWith("vanish:"));
    } else if (Array.isArray(data.effects) && data.effects.length > 0) {
      const nowMs = Date.now();
      player.activeEffects = withEndTimes(data.effects, nowMs, spellParticles);
      player.isVanished = data.effects.some((e: any) => e.id?.startsWith && e.id.startsWith("vanish:"));
    }
  }
  if (cache.pendingEffects) {
    cache.pendingEffects.delete(player.id);
  }

  if (data.id === cachedPlayerId) {
    setSelfPlayerSpriteLoaded(true);
  }

  if (data.id === cachedPlayerId) {
    setCameraX(player.position.x - window.innerWidth / 2 + 8);
    setCameraY(player.position.y - window.innerHeight / 2 + 48);
    window.scrollTo(getCameraX(), getCameraY());
    updateFriendsList({friends: data.friends || []});
    createPartyUI(data.party || [], Array.from(cache.players));
    createGuildUI(data.guild || [], data.guild_name || null);
    updateXp(data.stats.xp, data.stats.level, data.stats.max_xp);
  }
}

export { createPlayer };
import Cache from "./cache.js";
import { showsPlayerBars } from "./playerbars.js";
const cache = Cache.getInstance();
import { cachedPlayerId, setSelfPlayerSpriteLoaded } from "./socket.js";
import { updateFriendsList } from "./friends.js";
import { getCameraX, getCameraY, setCameraX, setCameraY } from "./renderer.js";
import { createPartyUI, createGuildUI, updateGuildMemberOnlineStatus, updatePartyMemberOnlineStatus } from "./ui.js";
import { updateXp } from "./xp.js";
import { drawSpeech } from "./chat.js";
import { getCachedImage } from "./images.js";
import { config } from "../web/global.js";
import { snapWorld, unzoomAbout, worldZoom } from "./worldzoom.js";
import { initializeLayeredAnimation, wornExtras } from "./layeredAnimation.js";
import { getVisibleLayersSorted } from "./layeredAnimation.js";
import { bodyNow, bodyOf } from "./bodylook.js";
import { hidesLook } from "./classlooks.js";
import { drawLayers } from "./layercanvas.js";
import { formatDuration } from "./tooltip.js";
import { NUMBER_FONT, TEXT_FONT } from "./fonts.js";
import { inPartyOf } from "./partytarget.js";
import { hasName } from "./names.js";
import { drawPlateText } from "./nameplatecache.js";
import { PLAYER_FEET } from "./depthorder.js";
import { BAR_LENGTH, fillBar, inScreenPixels, nameFont, nameLine, titleFont, titleLineAt, UNDER_PLAYER_FEET } from "./namesize.js";
import { drawCharacterShadow, figureOf } from "./charactershadow.js";
import { carries, drawHand, headUpOf } from "./carry.js";
import { middleOf, raisedBy, scaleBody, sizeOf } from "./playersize.js";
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
    showDebuffs: function (context: CanvasRenderingContext2D) {
      if (!Array.isArray(this.activeEffects) || this.activeEffects.length === 0) return;

      const now = Date.now();
      // While the player's own character is stunned, the large mark of the stun stands here. The buff bar has them all.
      if (this.id === cachedPlayerId && longestStun(this.activeEffects.filter((e: any) => e.endTime > now), now, null)) return;
      // Buffs first, then debuffs. Visual-only effects excluded, and what an item gave or never ends: it is in the buff bar.
      const active = this.activeEffects
        .filter((e: any) => !e.isVisual && e.kind !== "item" && !isPermanent(e) && e.endTime > now)
        .sort((a: any, b: any) => (a.isDebuff ? 1 : 0) - (b.isDebuff ? 1 : 0))
        .slice(0, 10);
      if (active.length === 0) return;

      const iconSize = 18;
      const gap = 3;
      const maxPerRow = 5;
      const timerHeight = 12;
      const rowHeight = iconSize + timerHeight + gap;
      const top = this.renderPosition.y - raisedBy(this);
      const baseIconY = top - 95;

      const rows: any[][] = [];
      for (let i = 0; i < active.length; i += maxPerRow) {
        rows.push(active.slice(i, i + maxPerRow));
      }

      context.save();
      context.imageSmoothingEnabled = false;
      // One size on the screen at any zoom, kept the same height over the top of the head (about 28px over the anchor).
      unzoomAbout(context, this.renderPosition.x, top - 28);

      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        const rowWidth = row.length * iconSize + (row.length - 1) * gap;
        let x = Math.round(this.renderPosition.x - rowWidth / 2);
        const y = Math.round(baseIconY - r * rowHeight);

        for (const effect of row) {
          const isDebuff = effect.isDebuff === true;
          const iconUrl = effect.icon
            || cache.spells?.[effect.spell]?.spriteUrl
            || `${config.ASSET_SERVER_URL}/icon?name=missing_icon`;
          const img = getCachedImage(iconUrl);

          context.fillStyle = "rgba(0, 0, 0, 0.6)";
          context.fillRect(x - 1, y - 1, iconSize + 2, iconSize + 2);

          if (img.complete && img.naturalWidth > 0) {
            context.drawImage(img, x, y, iconSize, iconSize);
          }

          context.strokeStyle = isDebuff ? "rgba(255, 90, 90, 0.9)" : "rgba(120, 170, 255, 0.9)";
          context.lineWidth = 1;
          context.strokeRect(x - 0.5, y - 0.5, iconSize + 1, iconSize + 1);

          const stacks = Number(effect.stacks) || 1;
          if (stacks > 1) {
            context.font = `bold 10px ${NUMBER_FONT}`;
            context.textAlign = "right";
            context.fillStyle = "#ffd75e";
            context.strokeStyle = "black";
            context.lineWidth = 2;
            context.strokeText(`${stacks}`, x + iconSize, y + iconSize - 1);
            context.fillText(`${stacks}`, x + iconSize, y + iconSize - 1);
          }

          const remaining = Math.ceil((effect.endTime - now) / 1000);
          if (remaining > 0) {
            const label = formatDuration(remaining);
            context.font = `bold 10px ${NUMBER_FONT}`;
            context.textAlign = "center";
            context.fillStyle = "white";
            context.strokeStyle = "black";
            context.lineWidth = 2;
            context.strokeText(label, x + iconSize / 2, y + iconSize + timerHeight - 2);
            context.fillText(label, x + iconSize / 2, y + iconSize + timerHeight - 2);
          }

          x += iconSize + gap;
        }
      }

      context.restore();
    },
    showChat: function (context: CanvasRenderingContext2D) {
      // (over the cast bar and the spell's name while they are over this head: one's own are at the hotbar)
      const barOverHead = this.castingSpell && this.id !== cachedPlayerId;
      if (this.chat) drawSpeech(context, this.chat, this.renderPosition.x, this.renderPosition.y - raisedBy(this) - (barOverHead ? 50 : 20), this.chatType === "party" ? "#86b3ff" : "white");
    },
    showDamageNumbers: function (context: CanvasRenderingContext2D) {
      const now = performance.now();
      const duration = 1000;

      this.damageNumbers = this.damageNumbers.filter(
        (dmg) => now - dmg.startTime < duration
      );

      for (const dmg of this.damageNumbers) {
        const elapsed = now - dmg.startTime;
        const progress = elapsed / duration;

        const yOffset = progress * 40;
        const displayY = dmg.y - yOffset;

        const opacity = 1 - progress;

        // Numbers use the hotbar's font; "Miss" stays in the text font.
        const numberFont = dmg.isMiss ? TEXT_FONT : NUMBER_FONT;
        if (dmg.isCrit && !dmg.isHealing) {
          context.font = `bold 28px ${numberFont}`;
        } else {
          context.font = `bold 20px ${numberFont}`;
        }
        context.textAlign = "center";

        if (dmg.isAbsorb) {
          context.fillStyle = `rgba(180, 220, 255, ${opacity})`;
          context.strokeStyle = `rgba(60, 110, 180, ${opacity})`;
        } else if (dmg.isMiss) {

          context.fillStyle = `rgba(255, 255, 255, ${opacity})`;
          context.strokeStyle = `rgba(100, 100, 100, ${opacity})`;
        } else if (dmg.isHealing) {
          context.fillStyle = `rgba(0, 255, 0, ${opacity})`;
          context.strokeStyle = `rgba(0, 100, 0, ${opacity})`;
        } else if (dmg.isCrit) {

          context.fillStyle = `rgba(255, 215, 0, ${opacity})`;
          context.strokeStyle = `rgba(255, 140, 0, ${opacity})`;
        } else {
          context.fillStyle = `rgba(255, 0, 0, ${opacity})`;
          context.strokeStyle = `rgba(139, 0, 0, ${opacity})`;
        }

        const displayText = dmg.isMiss
          ? "Miss"
          : dmg.isAbsorb
          ? `+${dmg.value}`
          : dmg.isCrit && !dmg.isHealing
          ? `${dmg.value}!`
          : `${dmg.value}`;

        // One size on the screen at any zoom, rising from where it was struck.
        context.save();
        unzoomAbout(context, dmg.x, dmg.y);
        context.lineWidth = 3;
        context.strokeText(
          displayText,
          dmg.x,
          displayY
        );
        context.fillText(
          displayText,
          dmg.x,
          displayY
        );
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
    showCastbar: function (context: CanvasRenderingContext2D) {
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

      const barWidth = 110;
      const barHeight = 10;
      const barX = this.renderPosition.x - barWidth / 2;
      const barY = this.renderPosition.y - raisedBy(this) - 38;

      // Background
      context.fillStyle = "rgba(8, 8, 16, 0.9)";
      context.beginPath();
      context.roundRect(barX, barY, barWidth, barHeight, 3);
      context.fill();

      // Border
      context.strokeStyle = "rgba(160, 150, 130, 0.4)";
      context.lineWidth = 1;
      context.beginPath();
      context.roundRect(barX, barY, barWidth, barHeight, 3);
      context.stroke();

      // Fill color based on state
      if (this.castingInterrupted) {
        if (this.castingSpell === "Failed") {
          context.fillStyle = "rgba(220, 60, 60, 0.95)";
        } else {
          context.fillStyle = "rgba(120, 120, 130, 0.95)";
        }
      } else {
        context.fillStyle = "rgba(212, 168, 38, 0.95)";
      }

      context.beginPath();
      context.roundRect(barX + 1, barY + 1, (barWidth - 2) * progress, barHeight - 2, 2);
      context.fill();

      // Highlight
      context.fillStyle = "rgba(255, 255, 255, 0.12)";
      context.beginPath();
      context.roundRect(barX + 1, barY + 1, (barWidth - 2) * progress, (barHeight - 2) / 2, [2, 2, 0, 0]);
      context.fill();

      // Spell name
      context.font = "bold 10px 'Comic Relief'";
      context.fillStyle = "#e8e0d0";
      context.textAlign = "center";
      context.shadowColor = "rgba(0, 0, 0, 0.9)";
      context.shadowBlur = 3;
      context.fillText(this.castingSpell, this.renderPosition.x, barY - 5);
      context.shadowColor = "transparent";
      context.shadowBlur = 0;
    },
    renderAnimation: function (context: CanvasRenderingContext2D) {

      if (!this.layeredAnimation) {
        return;
      }

      context.save();
      scaleBody(context, this, this.renderPosition.x, this.renderPosition.y);
      this.renderLayeredAnimation(context);
      context.restore();
    },
    /** How buffs change the character's own look now, or null. */
    bodyLook: function () {
      return bodyNow(this, hidesLook(this) ? null : bodyOf(this.activeEffects));
    },
    renderLayeredAnimation: function (context: CanvasRenderingContext2D) {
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

      // Moves the whole nameplate (name, guild, bars, level) down from its place just under the feet.
      const uiOffset = 0;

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

      const isCurrent = data.id === currentPlayer?.id;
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

      // Drawn once with its stroke and shadow and kept as an image (nameplatecache.ts): each frame only stamps it.
      const zoom = worldZoom();
      const plateX = this.renderPosition.x;
      const plateTop = this.renderPosition.y + PLAYER_FEET + UNDER_PLAYER_FEET + uiOffset;
      let nameHalf = 0;
      inScreenPixels(context, plateX, plateTop, zoom, () => {
        // (the image has its shadow in it: stamped with one more it stood in a dark smudge)
        context.shadowColor = "transparent";
        nameHalf = drawPlateText(context, data.username, 0, nameLine(), nameFont(), nameColor!, 2) / zoom;
      });

      // The baseline of the lowest line, from the character's position: the bars go under it.
      const lastLine = PLAYER_FEET + UNDER_PLAYER_FEET + uiOffset + (this.guild_name ? titleLineAt() : nameLine()) / zoom;
      const barsY = this.renderPosition.y + lastLine + 6;

      let plateLeft = nameHalf;
      let plateRight = plateLeft;
      let plateBottom = lastLine + 14;

      if (this.guild_name) {
        context.shadowBlur = 1;
        let guildHalf = 0;
        inScreenPixels(context, plateX, plateTop, zoom, () => {
          context.shadowColor = "transparent";
          guildHalf = drawPlateText(context, `<${this.guild_name}>`, 0, titleLineAt(), titleFont(), "#c9a655", 1) / zoom;
        });
        context.shadowBlur = 2;
        plateLeft = Math.max(plateLeft, guildHalf);
        plateRight = Math.max(plateRight, guildHalf);
      }

      const isOwn = data.id === cachedPlayerId;
      // Targeted, in combat or hurt: the bars show over the head.
      const showBars = showsPlayerBars(this, isOwn);

      if (!this.isStealth && !this.isDead && !this.isGhost) {
        if (showBars) {
          context.fillStyle = "rgba(0, 0, 0, 0.8)";
          fillBar(context, this.renderPosition.x - BAR_LENGTH / 2, barsY, BAR_LENGTH);

          context.shadowBlur = 2;

          const maxHealth = this.stats.total_max_health || this.stats.max_health;
          const healthPercent = this.stats.health / maxHealth;
          if (healthPercent < 0.3) {
            context.fillStyle = "#C81D1D";
          } else if (healthPercent < 0.5) {
            context.fillStyle = "#C87C1D";
          } else if (healthPercent < 0.8) {
            context.fillStyle = "#C8C520";
          } else {
            context.fillStyle = "#519D41";
          }

          fillBar(context, this.renderPosition.x - BAR_LENGTH / 2, barsY, healthPercent * BAR_LENGTH);

          const absorbtion = this.stats.absorbtion || 0;
          if (absorbtion > 0) {
            const absorbWidth = Math.min(absorbtion / maxHealth, 1) * BAR_LENGTH;
            const absorbX = this.renderPosition.x - BAR_LENGTH / 2;
            const absorbY = barsY;
            context.save();
            context.shadowColor = "rgba(180, 220, 255, 0.7)";
            context.shadowBlur = 5;
            context.fillStyle = "rgba(180, 220, 255, 0.4)";
            fillBar(context, absorbX, absorbY, absorbWidth);
            context.shadowColor = "rgba(200, 230, 255, 0.95)";
            context.shadowBlur = 7;
            context.fillStyle = "rgba(210, 235, 255, 0.6)";
            context.fillRect(absorbX + Math.max(0, absorbWidth - 1.5), absorbY, 2, 3);
            context.restore();
          }
        }

        if (showBars) {
        context.fillStyle = "rgba(0, 0, 0, 0.8)";
        fillBar(context, this.renderPosition.x - BAR_LENGTH / 2, barsY + 5, BAR_LENGTH);
        context.fillStyle = "#469CD9";
        const maxStamina = this.stats.total_max_stamina || this.stats.max_stamina;
        fillBar(context, this.renderPosition.x - BAR_LENGTH / 2, barsY + 5, (this.stats.stamina / maxStamina) * BAR_LENGTH);
        }

        if (showBars) {
          plateLeft = Math.max(plateLeft, BAR_LENGTH / 2);
          plateRight = Math.max(plateRight, BAR_LENGTH / 2);
        }
      }

      // Margin for the text stroke and shadow.
      this.nameplate = { left: plateLeft + 2, right: plateRight + 2, bottom: plateBottom + 2 };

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
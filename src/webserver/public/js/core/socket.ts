import { stepsTo } from "./typingstep.js";
import { statLine } from "./statlines.js";
import { config } from "../web/global.js";
import { QUEUE_ASK_MS, queueHint } from "./loginqueuetext.js";
const version = config?.VERSION;
import "./events.ts";
import pako from "../libs/pako.js";
import packet from "./packetencoder.ts";
import { netStats, pingMeter } from "./netstats.js";
import { setPingSender } from "./netmenu.js";
import Cache from "./cache.ts";
import { updateTime, setHasWeather, setStormAmbience, setDarknessAmbience } from "./ambience.ts";
import { startCutscene, stopCutscene, holdWeather, repeatCutsceneState } from "./cutscene.js";
import { cutsceneHoldsInput } from "./cutscenehold.js";
import { inHandoffWindow as inWindow, skipSameWeather, weatherKey } from "./handoffkeep.ts";
import { keepGapPose } from "./gappose.ts";
import { setWeatherType, setWeatherData, setDirection } from "./renderer.ts";
import { addLightningStrike } from "./weather.ts";
import { setTornadoes } from "./tornado.ts";
import { setupItemTooltip, removeItemTooltip, hideItemTooltip, setupSpellTooltip } from "./tooltip.ts";
import { BIND_CONFIRM, equipData, needsBindConfirm, rowOf } from "./inventoryrows.ts";
import { confirmDialog } from "./toolkit.js";
import { endSpellCooldown, hotbarSaves, replaceHotbar, startPersistentSpellCooldown } from "./ui.js";
import { selfPrediction, moveData as numberedMove, selfCharging, takesUnnumbered } from "./selfpredict.ts";
import { loadProjectileIcon } from "./projectileicons.js";
import { sampleTime, pushSample, pushEcho, setServerTickRate, noteBatch, seedSamples, resetClockEpoch, lastRenderTime, renderHeadroom, getClockOffset, getTickMs, TELEPORT_PX } from "./movementsmoothing.ts";
import { renderMessageParts } from "./itemlinks.ts";
import { hasNewerClient, isNewMotd, keepReconnecting, reconnectDelay } from "./reconnect.ts";
import { audioSettingsApplied } from "./audio.js";
const cache = Cache.getInstance();

// Pending cooldown/lockout data from CLIENTCONFIG, applied after SPELLS populates the spell cache
let pendingSpellCooldowns: Record<string, number> | null = null;
let pendingSpellLockout = 0;

import { createPlayer } from "./player.ts";
import { setSelfDead, setSelfGhost, clearSelfDeath, showReviveOfferPopup, hideReviveOfferPopup, noteGhostDestination, setCorpseMarker, clearCorpseMarker } from "./death.js";
import { setSpiritHealer } from "./spirithealer.js";
import { updateFriendsList, updateIgnoredList } from "./friends.ts";
import { startStatPreview, noteSelfSpritesChanged } from "./preview.js";
import { createInvitationPopup } from "./invites.ts";
import { onDungeonSettings } from "./dungeonsettings.js";
import { raiseGates } from "./battlestate.js";
import { inPartyOf, selectedPlayerOf, setFarPartyTarget, setFarPartyTargetAnim, setPartyTarget } from "./partytarget.ts";
import { showTrade, closeTrade } from "./trade.ts";
import { startDuelCountdown, onDuelStarted, onDuelEnded, clearDuel } from "./duel.ts";
import { showVendor, closeVendor, refreshVendor } from "./vendor.ts";
import { showAuctionList, showAuctionMine, auctionAnswer, refreshAuction } from "./auction.ts";
import { setMailboxes, showMail, mailSent, setUnreadMail, closeMail, refreshMail } from "./mail.ts";
import { setCraftStations, showCraftRecipes, craftProgress, craftResult } from "./crafting.ts";
import { setProfessions } from "./professions.ts";
import { showTrainer, refreshTrainer } from "./trainer.ts";
import { inspectClass, onSubclass, onTalents, showSheetClass } from "./subclasswindow.ts";
import { setPartyRoles } from "./partyroles.ts";
import { showResource } from "./resourcebar.ts";
import { withEndTimes } from "./effecttime.ts";
import { applyGatherSpawn, applyGatherDespawn, clearGatherNodes, heldGatherNodes, dropGatherNodesNotResent } from "./gathering.ts";
import { applyFishing, chooseActivity, clearFishing } from "./fishing.ts";
import { applyTimingBar, closeTimingBar } from "./timingbar.ts";
import { setActivityTiles } from "./tileuse.ts";
import { clearFootprints, setTileFootprints } from "./footprints.ts";
import { setTileWaves } from "./tilewaves.ts";
import { seedSnowCover, setTileSnow } from "./snowcover.ts";
import { setTileReflect } from "./reflection.ts";
import { rememberVisit } from "./visitedmaps.ts";
import { startItemCooldown, refreshHotbarItems, clearItemCooldowns } from "./consumables.ts";
import { clearStandingNotifications, showNotification } from "./notifications.ts";
import { blockedWhileLoggingOut, endLogoutCountdown, isLoggingOut, logoutCloseMode, startLogoutCountdown } from "./logoutcountdown.ts";
import { updateFriendOnlineStatus } from "./friends.js";
import loadMap, { isChunkCached } from "./map.ts";
import {
  createPartyUI,
  createGuildUI,
  updateGuildMemberOnlineStatus,
  updatePartyMemberOnlineStatus,
  updatePartyMemberStats,
  fpsSlider,
  musicSlider,
  effectsSlider,
  ambienceSlider,
  weatherSlider,
  mutedCheckbox,
  autoLootCheckbox,
  epilepsyCheckbox,
  statUI,
  onlinecount,
  progressBarContainer,
  inventoryGrid,
  chatMessages,
  usernameLabel,
  levelLabel,
  damageLabel,
  healingLabel,
  resilienceLabel,
  armorLabel,
  critChanceLabel,
  critDamageLabel,
  avoidanceLabel,
  collectablesUI,
  castSpell,
  spellBookUI,
  loadHotbarConfiguration,
  hotbarSlots,
  equipmentLeftColumn,
  equipmentRightColumn,
  equipmentBottomCenter,
  setupInventorySlotHandlers,
  updateCurrencyDisplay,
  updateBuffBar,
  startSpellCooldown,
  startSpellLockout,
  spellCooldowns,
  clearSpellCooldowns,
  flushInventorySlots,
} from "./ui.ts";
import { updateXp } from "./xp.ts";
import { setGameLooks } from "./gamelooks.ts";
import { latestAnchor, setNpcHours, walkOf, type WalkAnchor } from "./npcwalking.ts";
import { keepAskingTime, serverClock } from "./serverclock.ts";
import { createNPC, NPC_LONGEST_ARRIVAL_MS, npcsFadedIn, reinitNpcSprite, sellsThings, trainsPlayers } from "./npc.ts";
import { applyCreatureSpawn, applyCreatureDespawn, applyCreatureMove, applyCreatureState, applyCreatureHealth, applyCreatureCombatText, applyCreatureTap, applyCreatureLootable, applyCreatureUses, applyCreatureXp, applyCreatureCast, applyCreatureCastEnd, applyCreatureAuras, clearCreatures, parseCreatureTarget, creaturePositionFor } from "./creature.ts";
import { CREATURE_MOVE_HEADER, decodeCreatureMoves } from "./creaturemoves.ts";
import { POSE_DATAGRAM_HEADER, applyPoseDatagram, applyPoseUpdate, faceArrival, poseMark, reapplyPose, sheetPoseState } from "./posepacket.ts";
import { planSelfSpawn } from "./selfspawn.ts";
import { layerSheetsChanged } from "./layersheets.ts";
import { setWorldMap } from "./worldmapdata.js";
import { setPartyPlaces } from "./partyplaces.js";
import { raiseSolid, lowerSolid, clearSolids, MAX_PREDICT_MS, GapLog, MAX_GAP_UPDATES, GAP_DONE_WAIT_MS, speedMultiplierOf, setClientSpeeds, startEase, planHandoffDone, madeUpPoint, planPaceArm, planStopPace, hasAnchor, HandoffSettle, HandoffPace, KeptWalkDating, clearHeld, heldDirection, gapDirection, advanceSelf, beginPoint } from "./handoffwalk.ts";
import { doneFacing, doneSend, doneWalk, walkAtSwitch } from "./resumesend.ts";
import { stopAfterMapLoad } from "./mapstop.ts";
import { leaveHold, type Leave } from "./leavehold.ts";
import { getIsKeyPressed, getIsMoving, getStickDirection, pressedKeys, setLastSentDirection } from "./input.js";
import parseAPNG from "../libs/apng_parser.js";
import { getCookie } from "./cookies.ts";
import { createCachedImage } from "./images.ts";
import { encodeFrame, FrameDecoder, decodeCloseReason } from "./wtframing.ts";
import { setTileSounds } from "./tilesounds.ts";
import { zonesLoaded } from "./areazones.js";
import { hasDesktopHost, reportRealm } from "./desktophost.js";
import { zonesOfKind } from "./zonelogic.js";
import { setPlateSize, setSpeechSize } from "./namesize.js";
import { setFaintPlates } from "./namefade.js";
import { setNpcReach } from "./quest.js";
import { setZoomLimits, widestView } from "./worldzoom.js";
import { sameName } from "./names.js";
import { heldMapHashes, wholeLoadMap } from "./mapmeta.js";
import { applyGround } from "./bossareas.js";
import { particleRegistry, resolveParticles, spellParticles } from "./particleregistry.js";
import { setCrowdParticlesMax, setEffectParticlesMax } from "./effectparticles.js";
import { setShadowStrength } from "./charactershadow.js";
import { carries, setDragLooks } from "./carry.js";
import { dragEnded } from "./playerdrag.js";
import { setLootList, showLoot } from "./lootlist.js";

let socket: WebTransport;
let streamWriter: WritableStreamDefaultWriter<Uint8Array> | null = null;
let streamReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
let streamDecoder: FrameDecoder = new FrameDecoder();
let transportReady: boolean = false;
let connectionToken: any = null;
let pendingAuthResolve: (() => void) | null = null;

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const certHashes = new Map<string, string>();

function certOrigin(server: any): string {
  return `${server.useSSL ? "https" : "http"}://${normalizeGameHost(server.publicHost)}:${server.port}`;
}

async function fetchServerCertHash(server: any): Promise<string | undefined> {
  try {
    const origin = certOrigin(server);
    const known = certHashes.get(origin);
    if (known) return known;
    const url = `${origin}/wt-cert-hash`;
    const response = await fetch(url);

    if (!response.ok) {
      return undefined;
    }

    const data = await response.json();
    if (data && data.algorithm === "sha-256" && typeof data.value === "string" && data.value.length > 0) {
      certHashes.set(origin, data.value);
      return data.value;
    }
  } catch (error) {
    console.warn("Failed to fetch WebTransport certificate hash:", error);
  }

  return undefined;
}

async function buildWebTransportOptions(server: any): Promise<any> {
  const configured = (config as any)?.GAME_WT_CERT_HASH;

  if (typeof configured === "string" && configured.length > 0 && !configured.startsWith("__VAR.")) {
    if (configured === "off") return undefined;
    return { serverCertificateHashes: [{ algorithm: "sha-256", value: base64ToBytes(configured) }] };
  }

  const hash = await fetchServerCertHash(server);
  if (!hash) return undefined;

  return { serverCertificateHashes: [{ algorithm: "sha-256", value: base64ToBytes(hash) }] };
}


let lastInventorySlotCount = 25;

function rebuildInventoryGrid() {
  if (!cache.inventory) return;
  const slots = lastInventorySlotCount;
  const data = cache.inventory;

  inventoryGrid.querySelectorAll(".slot").forEach((slot) => {
    removeItemTooltip(slot as HTMLElement);
    inventoryGrid.removeChild(slot);
  });

  const slotArray: (any | null)[] = new Array(slots).fill(null);
  const unplaced: any[] = [];
  data.forEach((item: any) => {
    if (item.equipped) {
      let equippedCount = 1;
      if (item.bag_slots != null && item.bag_slots > 0 && cache.bags) {
        equippedCount = 0;
        for (const slotName of ['slot_1', 'slot_2', 'slot_3', 'slot_4']) {
          if (cache.bags[slotName] && cache.bags[slotName].toLowerCase() === item.name.toLowerCase()) {
            equippedCount++;
          }
        }
      }
      const remainingQty = item.quantity - equippedCount;
      if (remainingQty > 0) {
        const remaining = { ...item, equipped: false, quantity: remainingQty };
        if (remaining.slot != null && remaining.slot >= 0 && remaining.slot < slots && !slotArray[remaining.slot]) {
          slotArray[remaining.slot] = remaining;
        } else {
          unplaced.push(remaining);
        }
      }
      return;
    }
    if (item.slot != null && item.slot >= 0 && item.slot < slots && !slotArray[item.slot]) {
      slotArray[item.slot] = item;
    } else {
      unplaced.push(item);
    }
  });
  let nextSlot = 0;
  for (const item of unplaced) {
    while (nextSlot < slots && slotArray[nextSlot] !== null) nextSlot++;
    if (nextSlot < slots) {
      slotArray[nextSlot] = item;
      item.slot = nextSlot;
      nextSlot++;
    }
  }

  for (let i = 0; i < slots; i++) {
    const slot = document.createElement("div");
    slot.classList.add("slot");
    slot.classList.add("ui");
    slot.dataset.inventoryIndex = i.toString();
    const item = slotArray[i];
    if (item) {
      slot.classList.add((item.quality || "common").toLowerCase());
      if (item.iconUrl) {
        createCachedImage(item.iconUrl).then((iconImage) => {
          iconImage.draggable = false;
          iconImage.style.pointerEvents = "none";
          iconImage.width = 32;
          iconImage.height = 32;
          slot.appendChild(iconImage);
          if (item.quantity > 1) {
            const ql = document.createElement("div");
            ql.classList.add("quantity-label");
            ql.innerText = `x${item.quantity}`;
            ql.style.pointerEvents = "none";
            slot.appendChild(ql);
          }
          slot.dataset.itemName = item.name;
          if (item.id != null) slot.dataset.itemId = String(item.id);
          slot.dataset.itemType = item.type;
          if (item.bag_slot) slot.dataset.bagSlot = item.bag_slot;
          if (item.type === "equipment") slot.dataset.equipmentSlot = item.equipment_slot;
          slot.draggable = true;
          slot.setAttribute("draggable", "true");
          setupItemTooltip(slot, () => {
            const n = slot.dataset.itemName;
            if (!n || !cache.inventory) return null;
            return rowOf(cache.inventory, slot.dataset.itemId, n);
          });
        });
      } else {
        slot.innerHTML = `${item.name}${item.quantity > 1 ? `<br>x${item.quantity}` : ""}`;
        slot.dataset.itemName = item.name;
        if (item.id != null) slot.dataset.itemId = String(item.id);
        slot.dataset.itemType = item.type;
        if (item.bag_slot) slot.dataset.bagSlot = item.bag_slot;
        if (item.type === "equipment") slot.dataset.equipmentSlot = item.equipment_slot;
        slot.draggable = true;
        slot.setAttribute("draggable", "true");
        setupItemTooltip(slot, () => {
          const n = slot.dataset.itemName;
          if (!n || !cache.inventory) return null;
          return rowOf(cache.inventory, slot.dataset.itemId, n);
        });
      }
    } else {
      slot.classList.add("empty");
    }
    inventoryGrid.appendChild(slot);
  }
  setupInventorySlotHandlers();
}

function sendRequest(data: any) {
  // A logout counting down: moves, casts and activities are not sent (logoutcountdown.ts); the server refuses them too.
  if (blockedWhileLoggingOut(data?.type)) return;
  // Someone who cannot stop: the engine takes no stop, so the walk here goes on too.
  if (data?.type === "MOVEXY" && String(data.data).toUpperCase() === "ABORT" && selfCharging(Array.from(cache.players).find((player: any) => player.id === cachedPlayerId), Date.now())) return;
  // Every walk input is numbered while the walk is played here (selfpredict.ts), whichever part of the game sends it
  // (keys, the stick, a stop on chat focus or a stealth change, the handoff): the walk here follows it too.
  if (data?.type === "MOVEXY" && typeof data.data === "string" && selfPrediction.active) {
    const self = Array.from(cache.players).find((player: any) => player.id === cachedPlayerId);
    data = { ...data, data: numberedMove(data.data, performance.now(), self) };
  }
  const encoded = packet.encode(JSON.stringify(data));
  // What is sent, by size, for the network overlay (F3, netstats.ts).
  netStats.sent(encoded.byteLength);
  sendRawFrame(encoded);
}

/** The view's size, so the server sends creatures from past its edges and they come and go off screen. */
let viewSizeTimer: ReturnType<typeof setTimeout> | null = null;
function sendViewSize() {
  if (viewSizeTimer) { clearTimeout(viewSizeTimer); viewSizeTimer = null; }
  sendRequest({ type: "VIEW_SIZE", data: widestView() });
}
/** After a resize settles. */
function sendViewSizeSoon() {
  if (viewSizeTimer) clearTimeout(viewSizeTimer);
  viewSizeTimer = setTimeout(sendViewSize, 250);
}

/** Esc or Cancel during a logout countdown: the server ends it and answers LOGOUT_CANCELLED. */
function cancelLogout(): void {
  endLogoutCountdown();
  sendRequest({ type: "LOGOUT_CANCEL", data: null });
}

/** A countdown begins standing still: the server stops the walk, and the keys held start no other. */
function stopMovementForLogout(): void {
  pressedKeys.clear();
}

/** The logout happened: to the character list, or to the start page. */
function loggedOut(mode: "logout" | "character"): void {
  endLogoutCountdown();
  if (mode === "character") {
    void leaveForCharacterList();
    return;
  }
  closeHandled = true;
  transportReady = false;
  window.location.href = "/";
}

async function leaveForCharacterList(): Promise<void> {
  // Slot order not yet sent goes now, while the stream is open (beforeunload would find it closed).
  flushInventorySlots();
  closeHandled = true;
  transportReady = false;
  try {
    socket.close({ closeCode: 1000, reason: "Change character" });
    await Promise.race([socket.closed.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 1000))]);
  } catch {
    // Already closed by the node.
  }
  window.location.href = "/character";
}

function sendRawFrame(bytes: Uint8Array) {
  if (!streamWriter) return;
  try {
    streamWriter.write(encodeFrame(bytes)).catch((error) => {
      console.error("Frame write failed:", error);
    });
  } catch (error) {
    console.error("Frame write failed:", error);
  }
}

// Make sendRequest available globally for dynamically imported modules
(window as any).sendRequest = sendRequest;

const pendingMapChunkRequests = new Map<string, {resolve: (data: any) => void, reject: (error: Error) => void}>();
const pendingTilesetRequests = new Map<string, {resolve: (data: any) => void, reject: (error: Error) => void}>();

const tilesetChunks = new Map<string, {chunks: string[], totalChunks: number, received: number}>();

let loadPlayersProcessing = false;
const loadPlayersQueue: any[] = [];

// Global item cache for looking up item details by name
const itemsByName = new Map<string, any>();

function systemChatLine(box: HTMLElement, data: any, channel: "party" | "guild"): void {
  const isMotd = !!data?.motd || (channel === "guild" && String(data?.message ?? "").startsWith("Guild Message of the Day: "));
  if (isMotd && !isNewMotd(String(data?.message ?? ""))) return;
  const line = document.createElement("div");
  line.classList.add("message", "ui");
  line.style.userSelect = "text";
  const stamp = document.createElement("span");
  stamp.textContent = `${new Date().toLocaleTimeString()} `;
  const said = document.createElement("span");
  said.className = `${channel}-message`;
  if (isMotd) said.classList.add("guild-motd");
  const id = Number(data?.achievementId);
  if (data?.achievement && Number.isFinite(id)) {
    said.append(`${String(data.who ?? "")} has completed `);
    const link = document.createElement("span");
    link.className = "achievement-link";
    link.textContent = `[${String(data.achievement)}]`;
    link.setAttribute("role", "link");
    link.tabIndex = 0;
    const follow = () => import("./achievements.js").then((m) => m.focusAchievement(id));
    link.addEventListener("click", follow);
    link.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      e.stopPropagation();
      follow();
    });
    said.appendChild(link);
  } else {
    said.textContent = String(data?.message ?? "");
  }
  line.append(stamp, said);
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
}

function playerChatLine(
  box: HTMLElement,
  nameClass: string,
  username: string,
  messageClass: string | null,
  data: any,
  padded: boolean,
): void {
  const line = document.createElement("div");
  line.classList.add("message", "ui");
  line.style.userSelect = "text";
  const outer = document.createElement("span");
  const name = document.createElement("span");
  name.className = nameClass;
  name.textContent = padded ? `${username}: ` : `${username}:`;
  const said = document.createElement("span");
  if (messageClass) said.className = messageClass;
  renderMessageParts(said, String(data.message), data.links ?? []);
  outer.append(`${new Date().toLocaleTimeString()} `, name);
  if (!padded) outer.append(" ");
  outer.appendChild(said);
  line.appendChild(outer);
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
}

function getMissingIconUrl(): string {
  return `${config.ASSET_SERVER_URL}/icon?name=missing_icon`;
}

function createSpellIconImage(src: string | null | undefined, onReady: (img: HTMLImageElement) => void): HTMLImageElement {
  const img = new Image();
  img.draggable = false;
  img.width = 32;
  img.height = 32;
  img.onload = () => onReady(img);
  img.onerror = () => {
    if (img.src !== getMissingIconUrl()) img.src = getMissingIconUrl();
  };
  img.src = src || getMissingIconUrl();
  return img;
}

let cachedPlayerId: string | null = null;
let sessionActive: boolean = false;

let closeHandled = false;

let snapshotRevision: number | null = null;
let snapshotApplied: boolean = false;
let animationUpdateBuffer: Array<{id: string, name: string, data: any, revision: number}> = [];
let pendingMovements: Array<{id: string, _data: any, revision: number}> = [];
let pendingSpriteAnimations: Array<{id: string, animationState: string, bodySprite: any, headSprite: any, mountSprite: any, armorHelmetSprite: any, armorShoulderguardsSprite: any, armorNeckSprite: any, armorHandsSprite: any, armorChestSprite: any, armorFeetSprite: any, armorLegsSprite: any, armorWeaponSprite: any, armorOffHandWeaponSprite?: any, armorBeltSprite?: any, armorCapeSprite?: any, armorWristguardsSprite?: any, mounted?: boolean}> = [];

const PENDING_PROJECTILE_TTL_MS = 2000;
const pendingProjectiles: Array<{ data: any; expiresAt: number }> = [];
let pendingProjectileTimer: number | null = null;

function startPendingProjectilesProcessor() {
  if (pendingProjectileTimer !== null) return;
  pendingProjectileTimer = window.setInterval(() => {
    const now = performance.now();
    for (let i = pendingProjectiles.length - 1; i >= 0; i--) {
      if (pendingProjectiles[i].expiresAt <= now) {
        pendingProjectiles.splice(i, 1);
      }
    }

    if (pendingProjectiles.length === 0) {
      window.clearInterval(pendingProjectileTimer!);
      pendingProjectileTimer = null;
      return;
    }

    const pending = pendingProjectiles.splice(0, pendingProjectiles.length);
    for (const entry of pending) {
      dispatchProjectileData(entry.data, entry.expiresAt);
    }
  }, 250);
}

function queueProjectileForRetry(data: any, expiresAt: number) {
  if (performance.now() > expiresAt) return;
  pendingProjectiles.push({ data, expiresAt });
  startPendingProjectilesProcessor();
}

function dispatchProjectileData(data: any, expiresAt: number) {
  const player_id = data?.id;
  const target_id = data?.target_id;
  const time_to_travel = data?.time;
  const spell = data?.spell;
  const icon = data?.icon;
  const isThrown = data?.isThrown || false;

  if (!player_id || !time_to_travel) return;

  if (isThrown) {
    const targetX = Number(data?.targetX) || 0;
    const targetY = Number(data?.targetY) || 0;

    const sourcePos = creaturePositionFor(player_id)
      ?? Array.from(cache.players).find(p => p.id === player_id)?.position;
    if (!sourcePos) {
      queueProjectileForRetry(data, expiresAt);
      return;
    }

    if (icon && spell) void loadProjectileIcon(cache.projectileIcons, spell, icon);

    cache.projectiles.push({
      from: player_id,
      startX: sourcePos.x,
      startY: sourcePos.y,
      targetPlayerId: player_id,
      targetPos: { x: targetX, y: targetY },
      currentX: sourcePos.x,
      currentY: sourcePos.y,
      startTime: performance.now(),
      duration: time_to_travel * 1000,
      spell: spell || 'unknown',
      isThrown: true,
      particles: spellParticles(data?.particles),
      particleArrays: {} as Record<string, any[]>,
      lastEmitTime: {} as Record<string, number>,
    });
    return;
  }

  if (!target_id) return;

  // Either end can be a creature ("c:<id>"), so fall back to the creature cache.
  const sourcePos = creaturePositionFor(player_id)
    ?? Array.from(cache.players).find(p => p.id === player_id)?.position;

  const targetPos: { x: number; y: number } | null =
    creaturePositionFor(target_id)
    ?? Array.from(cache.players).find(p => p.id === target_id)?.position
    ?? null;
  if (!targetPos) {
    queueProjectileForRetry(data, expiresAt);
    return;
  }

  if (!sourcePos || !targetPos) {
    queueProjectileForRetry(data, expiresAt);
    return;
  }

  if (icon && spell) void loadProjectileIcon(cache.projectileIcons, spell, icon);

  cache.projectiles.push({
    from: player_id,
    startX: sourcePos.x,
    startY: sourcePos.y,
    targetPlayerId: target_id,
    targetPos: targetPos,
    currentX: sourcePos.x,
    currentY: sourcePos.y,
    startTime: performance.now(),
    duration: time_to_travel * 1000,
    spell: spell || 'unknown',
    particles: spellParticles(data?.particles),
    particleArrays: {} as Record<string, any[]>,
    lastEmitTime: {} as Record<string, number>,
  });
}

const setupEquipmentSlotHandlers = () => {
  const allEquipmentSlots = [
    ...equipmentLeftColumn.querySelectorAll(".slot"),
    ...equipmentRightColumn.querySelectorAll(".slot"),
    ...equipmentBottomCenter.querySelectorAll(".slot"),
  ];

  allEquipmentSlots.forEach((slot) => {
    const slotType = slot.getAttribute("data-slot");

    slot.addEventListener("dragover", (event: Event) => {
      const dragEvent = event as DragEvent;
      dragEvent.preventDefault();
      if (dragEvent.dataTransfer) {

        if (dragEvent.dataTransfer.types.includes("equipment-slot")) {

          dragEvent.dataTransfer.dropEffect = "move";
        } else {
          dragEvent.dataTransfer.dropEffect = "none";
        }
      }
    });

    slot.addEventListener("dragleave", () => {
      (slot as HTMLElement).style.border = "";
    });

    slot.addEventListener("drop", (event: Event) => {
      const dragEvent = event as DragEvent;
      dragEvent.preventDefault();
      (slot as HTMLElement).style.border = "";

      if (dragEvent.dataTransfer) {
        const itemName = dragEvent.dataTransfer.getData("inventory-item-name");
        const itemSlot = dragEvent.dataTransfer.getData("equipment-slot");
        const slotIndex = dragEvent.dataTransfer.getData("inventory-rearrange-index");

        if (itemName && itemSlot === slotType) {
          const row = rowOf(cache.inventory || [], dragEvent.dataTransfer.getData("inventory-item-id"), itemName);
          // A copy that binds when equipped is put on only once its player agrees.
          if (needsBindConfirm(row)) {
            void confirmDialog({ title: `Equip ${itemName}?`, body: BIND_CONFIRM, okLabel: "Equip" }).then((agreed) => {
              if (agreed) sendRequest({ type: "EQUIP_ITEM", data: equipData(row, itemName, slotIndex ? parseInt(slotIndex) : undefined) });
            });
            return;
          }
          sendRequest({
            type: "EQUIP_ITEM",
            data: equipData(rowOf(cache.inventory || [], dragEvent.dataTransfer.getData("inventory-item-id"), itemName), itemName, slotIndex ? parseInt(slotIndex) : undefined),
          });
          const invSlot = inventoryGrid.querySelector(`[data-item-name="${itemName}"]`) as HTMLElement;
          if (invSlot) {
            const invItem = (cache.inventory || []).find((i: any) => i.name === itemName);
            if (invItem && invItem.quantity > 1) {
              invItem.quantity -= 1;
              const ql = invSlot.querySelector('.quantity-label');
              if (ql) ql.textContent = `x${invItem.quantity}`;
            } else {
              invSlot.innerHTML = '';
              invSlot.dataset.itemName = '';
              invSlot.dataset.itemType = '';
              delete (invSlot as any).dataset.equipmentSlot;
              invSlot.classList.add('empty');
              (invSlot as any).draggable = false;
            }
          }
        }
      }
    });
  });
};

function normalizeGameHost(host: string): string {
  if (host === "localhost") return "127.0.0.1";
  return host;
}

// Set when the gateway refused the connection token because the realm needs a subscription.
let subscriptionRequired = false;

// Opens a WebTransport session to one game server (a realm entry, or a cluster node: { publicHost, port, wtPort, useSSL }).
async function openGameTransport(server: any, marks?: { cert?: number; ready?: number }): Promise<WebTransport> {
  if (!server.wtPort) {
    throw new Error('Game server does not advertise a WebTransport port');
  }

  const gameServerUrl = `https://${normalizeGameHost(server.publicHost)}:${server.wtPort}`;
  const options = await buildWebTransportOptions(server);
  if (marks) marks.cert = performance.now();
  console.info(
    `WebTransport: connecting to ${gameServerUrl}` +
      (options ? " with a pinned certificate hash" : " using normal certificate validation"),
  );
  const gameTransport = new WebTransport(gameServerUrl, options);
  try {
    await gameTransport.ready;
  } catch (error) {
    // The node may have a new certificate: the hash kept for it is asked again next time.
    certHashes.delete(certOrigin(server));
    throw error;
  }
  if (marks) marks.ready = performance.now();
  return gameTransport;
}

/** The name of a realm by its id, as realm selection shows it, or null when it cannot be found. */
async function realmName(id: string | null): Promise<string | null> {
  if (!id) return null;
  try {
    const response = await fetch('/api/gateway/servers');
    if (!response.ok) return null;
    const server = (await response.json())?.servers?.find((s: any) => s.id === id);
    return server ? server.name || server.id : null;
  } catch {
    return null;
  }
}

async function connectThroughGateway(): Promise<WebTransport | undefined> {

  // A failed request never leaves an earlier, expired ticket (perhaps bound to another node) in use.
  connectionToken = null;
  try {
    // The realm picked at realm selection: a ticket for a cluster realm is bound to one of its nodes.
    const realm = localStorage.getItem('selectedServerId');
    const tokenUrl = realm ? `/api/gateway/connection-token?realm=${encodeURIComponent(realm)}` : '/api/gateway/connection-token';
    for (;;) {
      const tokenResponse = await fetch(tokenUrl);
      if (!tokenResponse.ok) {
        // A realm that locks Log In to subscribers: the character page says so.
        if (tokenResponse.status === 403 && (await tokenResponse.json().catch(() => null))?.subscription) {
          subscriptionRequired = true;
          window.location.href = '/character';
          return undefined;
        }
        throw new Error('Failed to obtain connection token from gateway');
      }
      const answer = await tokenResponse.json();
      // The node takes only so many logins at a time (the gateway's login queue): the page waits its turn, asking every
      // second, which also keeps its place.
      if (answer?.queued === true) {
        const { setLoadingEyebrow, setLoadingHint } = await import('./ui.js');
        setLoadingEyebrow("In queue");
        setLoadingHint(queueHint(Number(answer.position), Number(answer.waiting), answer.etaSeconds ?? null, answer.starting === true));
        await new Promise((resolve) => setTimeout(resolve, QUEUE_ASK_MS));
        continue;
      }
      const { setLoadingEyebrow, setLoadingHint } = await import('./ui.js');
      setLoadingEyebrow("Loading");
      setLoadingHint("Connecting to the server");
      connectionToken = answer;
      break;
    }
  } catch (error) {
    console.error("Error obtaining connection token:", error);
  }

  if (!connectionToken) {
    throw new Error('Failed to obtain connection token from gateway');
  }

  if (connectionToken.node) {
    try {
      const transport = await openGameTransport(connectionToken.node);
      if (hasDesktopHost()) void realmName(localStorage.getItem('selectedServerId')).then(reportRealm);
      return transport;
    } catch (error: any) {
      console.error(
        "WebTransport: connecting to the realm's node failed:",
        error?.name,
        error?.message ?? error,
        error?.source ? `source=${error.source}` : "",
      );
      return undefined;
    }
  }

  const selectedServerId = localStorage.getItem('selectedServerId');

  if (selectedServerId) {

    try {

      const response = await fetch('/api/gateway/servers');
      if (!response.ok) {
        throw new Error('Failed to fetch server list');
      }

      const data = await response.json();
      const server = data.servers.find((s: any) => s.id === selectedServerId);

      if (server) {

        const transport = await openGameTransport(server);
        reportRealm(server.name || server.id);
        return transport;
      } else {
        if (reconnectAttempts > 0) return undefined;
        localStorage.removeItem('selectedServerId');
      }
    } catch (error: any) {
      console.error(
        "WebTransport: connecting to the selected server failed:",
        error?.name,
        error?.message ?? error,
        error?.source ? `source=${error.source}` : "",
      );
      // The selected server is down: a reconnect tries it again next time, not another realm's server.
      if (reconnectAttempts > 0) return undefined;
      localStorage.removeItem('selectedServerId');
    }
  }

  try {
    const response = await fetch('/api/gateway/servers');
    if (!response.ok) {
      throw new Error('Failed to fetch server list from gateway');
    }

    const data = await response.json();

    if (!data.servers || data.servers.length === 0) {
      throw new Error('No game servers available');
    }

    const healthyServers = data.servers.filter((s: any) => s.status === 'online' || s.status === 'healthy');

    if (healthyServers.length === 0) {
      throw new Error('No healthy game servers available');
    }

    const server = healthyServers[0];

    const transport = await openGameTransport(server);
    reportRealm(server.name || server.id);
    return transport;
  } catch (error: any) {
    console.error(
      "Error connecting through gateway:",
      error?.name,
      error?.message ?? error,
      error?.source ? `source=${error.source}` : "",
    );
  }
}

let isReconnecting = false;
let reconnectAttempts = 0;

async function initializeSocket() {

  if (isReconnecting) {
    throw new Error('Connection attempt already in progress');
  }

  isReconnecting = true;

  try {
    transportReady = false;

    const gatewayUrl = config.GATEWAY_URL;

    if (!gatewayUrl) {
      throw new Error('Gateway URL not configured');
    }

    socket = (await connectThroughGateway()) as WebTransport;

    if (!socket) {
      if (reconnectAttempts === 0 && !subscriptionRequired) {
        window.location.href = "/";
      }
      throw new Error('Failed to establish WebTransport connection');
    }

    try {
      await setupTransport();
    } catch (error) {
      if (reconnectAttempts > 0) {
        try {
          socket.close();
        } catch {
          // Already closed.
        }
      }
      throw error;
    }

    startInventoryFlushInterval();
  } finally {
    isReconnecting = false;
  }
}

async function setupTransport(preStream?: WebTransportBidirectionalStream | null) {

  const bidi = preStream ?? await socket.createBidirectionalStream();
  streamWriter = bidi.writable.getWriter();
  streamReader = bidi.readable.getReader();
  streamDecoder = new FrameDecoder();

  setupSocketHandlers();

  // Cleared before anything is sent: the login's answers can follow AUTH_CONNECT_SUCCESS in the same read.
  prepareLogin();

  receiveLoop();
  receiveDatagrams();

  const authenticated = authenticateConnection();
  sendLogin();
  await authenticated;

  transportReady = true;
  initializeConnection();
}

function authenticateConnection(): Promise<void> {
  return new Promise((resolve, reject) => {
    // The timeout belongs to this attempt only: a later connection (a SWITCH) waits with a resolver of its own.
    const resolveThis = () => {
      clearTimeout(authTimer);
      resolve();
    };
    const authTimer = setTimeout(() => {
      if (pendingAuthResolve === resolveThis) {
        pendingAuthResolve = null;
        reject(new Error("Authentication timeout"));
      }
    }, 10000);
    pendingAuthResolve = resolveThis;

    const authData = {
      token: connectionToken.token,
      timestamp: connectionToken.timestamp,
      expiresAt: connectionToken.expiresAt,
      signature: connectionToken.signature,
      useragent: window.navigator.userAgent || "unknown",
      // Both are part of the signed ticket: sent back as the Gateway signed them.
      origin: connectionToken.origin ?? window.location.origin,
      account: connectionToken.account ?? "",
      // Signed too when the ticket is bound to a cluster node; empty otherwise.
      nodeId: connectionToken.nodeId ?? "",
    };

    sendRawFrame(packet.encode(JSON.stringify({
      type: "AUTH_CONNECT",
      data: authData,
    })));
    if (handoffMarks && handoffMarks.auth_sent === undefined) handoffMarks.auth_sent = performance.now();
  });
}

/** What a fresh login clears: the players, the death UI, the snapshot and the queued movements. */
function resetWorldForLogin() {
  // A fresh world has nothing left over to sweep.
  cancelHandoffSweep();
  if (cache?.players) {
    cache.players.clear();
  }
  clearSelfDeath();
  snapshotRevision = null;
  snapshotApplied = false;
  animationUpdateBuffer = [];
  pendingMovements = [];
  pendingSpriteAnimations = [];
  import("./skeletons.js").then((m) => m.clearSkeletons());
}

function prepareLogin() {
  sessionActive = false;

  // A handoff that resumes keeps the player's id and the world: the new node gives the connection the same id.
  if (!handoffResume) {
    cachedPlayerId = null;
    (window as any).cachedPlayerId = null;
    resetWorldForLogin();
  }
}

/** LOGIN and AUTH (the session token). Without a token there is no login: back to the start page. */
/** A dragged player is let go (or was not heard of in time, carry.ts): they stand at `at` and may walk again. */
export function releaseCarried(id: unknown, at: { x: number; y: number } | null): void {
  const now = performance.now();
  carries.stop(id, now);
  const player = Array.from(cache.players).find((p) => String(p.id) === String(id));
  if (!player) return;
  player.canmove = true;
  if (at && player.position) {
    player.position.x = Math.round(at.x);
    player.position.y = Math.round(at.y);
    if (player.serverPosition) Object.assign(player.serverPosition, { x: Math.round(at.x), y: Math.round(at.y) });
  }
  // The points of the drag are not walked: they were drawn already (carry.ts Glide).
  if (player.position) player.moveSamples = seedSamples(player.position.x, player.position.y, now);
  if (player.id !== cachedPlayerId) return;
  if (at && selfPrediction.active) selfPrediction.place(Math.round(at.x), Math.round(at.y), now);
  selfPrediction.frozen = false;
  // A key held the whole time walks on now. It is only sent when it changes, so without this it did nothing until let
  // go and pressed anew.
  const typing = !!document.activeElement?.matches("input, textarea");
  const direction = typing ? "" : gapDirection(pressedKeys, getStickDirection()).toUpperCase();
  sendRequest({ type: "MOVEXY", data: direction || "ABORT" });
  setDirection(direction);
}

function sendLogin() {
  const sessionToken = getCookie("token");
  if (!sessionToken) {
    window.location.href = "/";
    return;
  }
  const language = navigator.language.split("-")[0] || navigator.language || "en";
  const gap = handoffResume && gapReports && getHandoffGap()
    ? (gapLog.started ? gapLog.report() : { segments: [], held: gapDirection(pressedKeys, getStickDirection()) })
    : null;
  // A session that logs in anew has no duel: one does not outlast a lost connection, and what said that it ended went
  // to the connection before this one (duel.ts). A handoff that resumes keeps it: the duel goes on at the next node.
  if (!handoffResume) clearDuel();
  sendRequest({ type: "LOGIN", data: null });
  // The maps this page keeps (mapmeta.ts): one the node finds unchanged comes as its spawn only.
  sendRequest({ type: "AUTH", data: sessionToken, language, mapMeta: heldMapHashes(), ...(gap ? { gap } : {}) });
  sendViewSize();
  gapSeq = 0;
  if (gap && gapUpdates) gapSentHeld = gap.held;
}

function initializeConnection() {
  reconnectAttempts = 0;
  closeHandled = false;
}

function setupSocketHandlers() {
  const transport = socket;
  transport.closed.then((info: any) => {
    // The session a SWITCH left: its close is the switch, not a lost connection.
    if (leftBySwitch.has(transport)) return;
    handleSocketClose(info);
  }).catch(() => {
    if (leftBySwitch.has(transport)) return;
    handleSocketClose({ closeCode: 1, reason: "" });
  });
}

const leftBySwitch = new WeakSet<WebTransport>();
let switchInProgress = false;
let switchesStarted = 0;
// How long a "switch" close that was read before its SWITCH packet waits for that packet.
const SWITCH_PACKET_WAIT_MS = 3000;
const SWITCH_LOOP_LIMIT = 3;
const SWITCH_COUNT_KEY = "nodeSwitches";
const SWITCH_CONNECT_TIMEOUT_MS = 5000;
let switchingStopped = false;
let handoffResume = false;
/** When HANDOFF_DONE last arrived (performance.now()), for the window of the player's own deferred SPAWN_PLAYER. */
let lastHandoffDoneAt: number | null = null;
/** The map HANDOFF_DONE named: a self spawn on another map right after it is a warp or respawn, not the handoff's. */
let lastHandoffDoneMap: string | null = null;
let lastHandoffDoneStamp: number | null = null;
/** The WEATHER content applied last: the same content from the node taking over is not applied again. */
let appliedWeatherKey: string | null = null;
/** The last weather the node sent (WEATHER, CHANGE_WEATHER): a login sends it before LOAD_MAP, which a reconnect keeps. */
let lastWeather: any = null;
/** The map shown (name and version, mapKeyOf): a reconnect to the same one keeps it as it is drawn. */
let shownMapKey: string | null = null;
const mapKeyOf = (map: any): string => `${String(map?.name ?? "").replace(/\.json$/i, "")}@${String(map?.mapVersion ?? "")}`;
/** A resumed handoff is under way or has just finished: the new node's first packets repeat what the client shows. */
function inHandoffWindow(): boolean {
  return inWindow(handoffResume, lastHandoffDoneStamp, performance.now());
}

const HANDOFF_SWEEP_MS = 4000;
let handoffHeld: {
  players: Set<any>;
  npcs: Set<any>;
  gather: ReturnType<typeof heldGatherNodes>;
  seenPlayers: Set<any>;
  seenNpcs: Set<any>;
  timer: ReturnType<typeof setTimeout> | null;
} | null = null;

/** The world as the client holds it, taken when the new node logs a resumed handoff in. */
function holdWorldForHandoffSweep() {
  cancelHandoffSweep();
  handoffHeld = {
    players: new Set(cache.players),
    // A scene's actors and props are this client's own: no node sends them again.
    npcs: new Set((cache.npcs ?? []).filter((n: any) => !String(n.id).startsWith("cs-")).map((n: any) => n.id)),
    gather: heldGatherNodes(),
    seenPlayers: new Set(),
    seenNpcs: new Set(),
    timer: null,
  };
}

function cancelHandoffSweep() {
  if (handoffHeld?.timer) clearTimeout(handoffHeld.timer);
  handoffHeld = null;
}

/** HANDOFF_DONE: the new node's initial world is on its way; what is still not re-sent after the window is dropped. */
function startHandoffSweep() {
  const held = handoffHeld;
  if (!held || held.timer) return;
  held.timer = setTimeout(() => {
    if (handoffHeld !== held) return;
    handoffHeld = null;
    for (const player of held.players) {
      if (!held.seenPlayers.has(player.id) && player.id !== cachedPlayerId) cache.players.delete(player);
    }
    if (held.npcs.size > 0 && cache?.npcs) {
      cache.npcs = cache.npcs.filter((n: any) => !(held.npcs.has(n.id) && !held.seenNpcs.has(n.id)));
    }
    dropGatherNodesNotResent(held.gather);
  }, HANDOFF_SWEEP_MS);
}

/** The switches followed since the last completed login. */
function switchCount(): number {
  try {
    const count = Number(sessionStorage.getItem(SWITCH_COUNT_KEY));
    return Number.isFinite(count) && count > 0 ? count : 0;
  } catch {
    return inPageSwitchCount;
  }
}
// Where the count is kept when sessionStorage cannot be used: only as long as the page.
let inPageSwitchCount = 0;

function saveSwitchCount(count: number) {
  inPageSwitchCount = count;
  try {
    sessionStorage.setItem(SWITCH_COUNT_KEY, String(count));
  } catch {
    // Storage unavailable: inPageSwitchCount only.
  }
}

/** A login completed on a node (or switching was given up): the count starts again. */
function clearSwitches() {
  inPageSwitchCount = 0;
  try {
    sessionStorage.removeItem(SWITCH_COUNT_KEY);
  } catch {
    // Storage unavailable.
  }
}

function stopSwitching() {
  switchingStopped = true;
  handoffSettle.cancel();
  cancelKeptWalk();
  endHandoffGap();
  closePreOpened(preOpened);
  clearSwitches();
  leftBySwitch.add(socket);
  closeHandled = true;
  transportReady = false;
  streamWriter = null;
  streamReader = null;
  try {
    socket.close({ closeCode: 0, reason: "switch" });
  } catch {
    // Already closed by the node.
  }
  console.error(`Stopped following SWITCH: ${SWITCH_LOOP_LIMIT} switches in a row without a login`);
  showNotification(
    `You have been disconnected from the server: too many server switches`,
    false,
    true
  );
}

/** The next node's transport, or an error once SWITCH_CONNECT_TIMEOUT_MS passes first (a late one is closed). */
async function openSwitchTransport(server: any, marks?: { cert?: number; ready?: number }): Promise<WebTransport> {
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const opening = openGameTransport(server, marks);
  opening.then(
    (late) => {
      if (!timedOut) return;
      try {
        late.close();
      } catch {
        // Already closed.
      }
    },
    () => {},
  );
  try {
    return await Promise.race([
      opening,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new Error(`The next node did not answer within ${SWITCH_CONNECT_TIMEOUT_MS / 1000}s`));
        }, SWITCH_CONNECT_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const HANDOFF_PREOPEN_MS = 10_000;
interface PreOpened {
  key: string;
  marks: { cert?: number; ready?: number };
  opening: Promise<{ transport: WebTransport; stream: WebTransportBidirectionalStream }>;
  closed: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}
let preOpened: PreOpened | null = null;

function nodeKey(server: any): string {
  return `${normalizeGameHost(String(server.publicHost))}:${server.wtPort}`;
}

function closePreOpened(pre: PreOpened | null) {
  if (!pre) return;
  pre.closed = true;
  if (pre.timer) clearTimeout(pre.timer);
  pre.timer = null;
  if (preOpened === pre) preOpened = null;
  pre.opening.then(({ transport }) => {
    try {
      transport.close();
    } catch {
      // Already closed.
    }
  }, () => {});
}

/** HANDOFF_PREPARE: the node the player is about to be handed to. Its session is opened now and idled. */
function preOpenNode(data: any) {
  if (switchingStopped || switchInProgress || isReconnecting || !transportReady) return;
  const wtPort = Number(data?.wtPort);
  if (typeof data?.publicHost !== "string" || !data.publicHost || !Number.isFinite(wtPort) || wtPort <= 0) return;
  const server = { publicHost: data.publicHost, port: data.port, wtPort, useSSL: data.useSSL };
  const key = nodeKey(server);
  if (preOpened && preOpened.key === key && !preOpened.closed) {
    // The same node again: the session is kept, and its time is not extended (the node closes an idle one at 15 s).
    return;
  }
  closePreOpened(preOpened);
  const marks: { cert?: number; ready?: number } = {};
  const pre: PreOpened = {
    key,
    marks,
    // The session and its stream; no login frame is sent, so the node holds no player for it.
    opening: openGameTransport(server, marks).then(async (transport) => ({ transport, stream: await transport.createBidirectionalStream() })),
    closed: false,
    timer: null,
  };
  pre.timer = setTimeout(() => closePreOpened(pre), HANDOFF_PREOPEN_MS);
  preOpened = pre;
  pre.opening.then(({ transport }) => {
    // The node ended it (its own timeout, a restart): it is not offered at the SWITCH.
    transport.closed.then(() => { pre.closed = true; }, () => { pre.closed = true; });
  }, () => {
    pre.closed = true;
    if (preOpened === pre) preOpened = null;
  });
}

async function transportForSwitch(server: any, handoff: boolean): Promise<{ transport: WebTransport; stream: WebTransportBidirectionalStream | null; used: boolean }> {
  const pre = preOpened;
  preOpened = null;
  if (pre) {
    if (pre.timer) clearTimeout(pre.timer);
    pre.timer = null;
    if (handoff && !pre.closed && pre.key === nodeKey(server)) {
      try {
        const ready = await Promise.race([
          pre.opening,
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The pre-opened session did not answer")), SWITCH_CONNECT_TIMEOUT_MS)),
        ]);
        if (!pre.closed) {
          if (handoffMarks) {
            handoffMarks.cert = pre.marks.cert;
            handoffMarks.ready = pre.marks.ready;
          }
          return { transport: ready.transport, stream: ready.stream, used: true };
        }
      } catch {
        // Not usable: a session is opened below.
      }
    }
    pre.closed = true;
    pre.opening.then(({ transport }) => { try { transport.close(); } catch { /* Already closed. */ } }, () => {});
  }
  const marks: { cert?: number; ready?: number } = {};
  const transport = await openSwitchTransport(server, marks);
  if (handoffMarks) {
    handoffMarks.cert = marks.cert;
    handoffMarks.ready = marks.ready;
  }
  return { transport, stream: null, used: false };
}

// The times of one handoff on the client (performance.now()), printed at the first position from the new node.
interface HandoffMarks {
  switch_rx: number;
  cert?: number;
  ready?: number;
  auth_sent?: number;
  handoff_done?: number;
  first_pos?: number;
  preopened: boolean;
  printTimer?: ReturnType<typeof setTimeout>;
}
let handoffMarks: HandoffMarks | null = null;

/** Prints the line of marks (ms since the SWITCH arrived; 0: done before it, by the pre-opened session or the kept hash). */
function printHandoffMarks() {
  const m = handoffMarks;
  if (!m) return;
  handoffMarks = null;
  if (m.printTimer) clearTimeout(m.printTimer);
  const since = (t: number | undefined) => (t === undefined ? "n/a" : String(Math.max(0, Math.round(t - m.switch_rx))));
  console.debug(
    `[handoff] client switch_rx->cert/wt_ready/auth_sent/handoff_done/first_pos ms: ${since(m.cert)}/${since(m.ready)}/${since(m.auth_sent)}/${since(m.handoff_done)}/${since(m.first_pos)}` +
      ` | pre-opened session ${m.preopened ? "used" : "not used"}`,
  );
}

/** The first position of the player from the new node after HANDOFF_DONE. */
function noteFirstPosition() {
  const m = handoffMarks;
  if (!m || m.handoff_done === undefined || m.first_pos !== undefined) return;
  m.first_pos = performance.now();
  printHandoffMarks();
}

// The walk the client predicts between HANDOFF_BEGIN (or the SWITCH) and HANDOFF_DONE (core/handoffwalk.ts, drawn by renderer.ts).
let handoffGap = false;
let handoffGapAt = 0;
// HANDOFF_BEGIN came and neither the SWITCH nor HANDOFF_STAY yet: the old node steps the player no more.
let handoffBegun = false;
// The fallback of a kept walk at HANDOFF_DONE (handoffwalk.ts): cancelled by a new switch, a closed socket and a real echo.
const handoffSettle = new HandoffSettle();
// The new node's echoes after a kept walk continue the predicted samples' timeline (handoffwalk.ts keptWalkShift).
const keptWalkDating = new KeptWalkDating();
// The local player's drawn position for a second after a handoff in which the client walked it (handoffwalk.ts HandoffPace, drawn by renderer.ts).
const handoffPace = new HandoffPace();
/** The dating ends (a switch, a closed socket, a map load, a reseed): the spots it held in the local player's samples are let go. */
function cancelKeptWalk() {
  keptWalkDating.cancel();
  handoffPace.release();
  const own: any = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  clearHeld(own?.moveSamples);
}
// The player was walking when the gap walk started (HANDOFF_BEGIN, or the SWITCH): the new node resumes that walk, so a key let go in the gap is told to it.
let walkedAtSwitch = false;
// The direction the player was known to walk in as the gap walk started (resumesend.ts): the new node resumes it by itself.
let walkDirectionAtSwitch = "";
// The node walks the gap as the client reports it with AUTH (HANDOFF_BEGIN's or the SWITCH's `report`; handoffwalk.ts GapLog).
let gapReports = false;
// ... and each change of key after AUTH as a HANDOFF_GAP (`gapUpdates`): an engine without it closes the connection on one.
let gapUpdates = false;
const gapLog = new GapLog();
// The number of the last gap report sent: AUTH's is 0, each HANDOFF_GAP after it (a change of key) one more.
let gapSeq = 0;
// The direction held in the last report sent, null before AUTH's or once one could not be sent: a change from it is sent.
let gapSentHeld: string | null = null;
// HANDOFF_DONE came before the node walked the newest report: the gap walk goes on until the answer to it (HANDOFF_GAP_DONE).
let gapDoneWait: { data: any; timer: ReturnType<typeof setTimeout> } | null = null;
// The local player's echoes sent before this (the node's clock) are of a walk that the answer to a report replaced.
let ownEchoesFrom = 0;
// The walk a finish took at once (finishGapWalk) ahead of the frames' time: the next frames' walk starts after it (gapFrameMs).
let gapFinishedAheadMs = 0;

/** The local player is being handed to another node and is walked on by the client for now. */
function getHandoffGap(): boolean {
  return handoffGap && performance.now() - handoffGapAt < MAX_PREDICT_MS;
}

/** The direction the player walked in as the gap walk started (walkAtSwitch), "" for none: the gap walk goes on from the last echo in it. */
function getWalkAtSwitch(): string {
  return walkDirectionAtSwitch;
}

/** The new node walks the gap the client reports: the gap walk's first step is taken as walked (gapStepMs). */
function getGapReports(): boolean {
  return gapReports;
}

/** The gap walk had a frame: its first step is behind (gapStepMs `started`, where the gap is reported). */
function gapWalkStarted(): boolean {
  return gapLog.started;
}

function noteGapFrame(direction: string, walkMs: number, now: number, from: number | null) {
  gapLog.frame(direction, walkMs, now, from);
  if (gapSentHeld === null || direction === gapSentHeld) return;
  const report = gapSeq < MAX_GAP_UPDATES ? gapLog.report() : null;
  if (!report) {
    gapSentHeld = null;
    return;
  }
  gapSeq++;
  gapSentHeld = report.held;
  sendRequest({ type: "HANDOFF_GAP", data: { seq: gapSeq, ...report } });
}

function finishGapWalk(direction: string): { walk: string; ms: number } | null {
  if (!gapReports) return null;
  const left = gapLog.stepLeft(getTickMs());
  if (!left || left.walk === direction) return null;
  gapLog.finish(left.ms);
  gapFinishedAheadMs += left.ms;
  return left;
}

function gapFrameMs(ms: number): number {
  const taken = Math.min(Math.max(0, ms), gapFinishedAheadMs);
  gapFinishedAheadMs -= taken;
  return ms - taken;
}

function noteGapChange() {
  if (gapSentHeld === null || !getHandoffGap()) return;
  const direction = gapDirection(pressedKeys, getStickDirection());
  if (direction === gapSentHeld) return;
  const finished = finishGapWalk(direction);
  const own: any = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  if (finished && own) advanceSelf(own, finished.walk, finished.ms, window.mapData);
  noteGapFrame(direction, 0, performance.now(), null);
}

function endHandoffGap() {
  handoffGap = false;
  handoffBegun = false;
  gapSentHeld = null;
  if (gapDoneWait) clearTimeout(gapDoneWait.timer);
  gapDoneWait = null;
}

function startHandoffGap(resume: boolean, report: boolean, updates: boolean) {
  handoffGap = resume;
  handoffGapAt = performance.now();
  gapReports = report;
  gapUpdates = report && updates;
  gapLog.reset();
  gapSeq = 0;
  gapSentHeld = null;
  if (gapDoneWait) clearTimeout(gapDoneWait.timer);
  gapDoneWait = null;
  ownEchoesFrom = 0;
  gapFinishedAheadMs = 0;
  walkedAtSwitch = getIsMoving() || getIsKeyPressed();
  const own: any = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  walkDirectionAtSwitch = walkAtSwitch(pressedKeys, getStickDirection(), own?.lastServerUpdate, performance.now());
  // A walk carried from an earlier gap would take this one's first step as a later one (gapStepMs).
  if (own) own.handoffWalk = undefined;
}

function beginHandoffGap(data: any) {
  if (switchInProgress || isReconnecting) return;
  handoffSettle.cancel();
  cancelKeptWalk();
  startHandoffGap(true, data?.report === true, data?.gapUpdates === true);
  const own: any = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  const point = own?.moveSamples ? beginPoint(own.moveSamples[own.moveSamples.length - 1], data, speedMultiplierOf(own)) : null;
  if (point && pushEcho(own.moveSamples, point.x, point.y, point.t)) {
    own.serverPosition.x = point.x;
    own.serverPosition.y = point.y;
    own.position.x = point.x;
    own.position.y = point.y;
  }
  handoffBegun = true;
  // The node drops all but PING/PONG until it sends the SWITCH or HANDOFF_STAY: moves wait for the node that has the player.
  movementAllowed = false;
}

function stayAfterHandoffBegin(at: any) {
  if (!handoffBegun || switchInProgress) return;
  const predicting = getHandoffGap();
  endHandoffGap();
  walkedAtSwitch = false;
  walkDirectionAtSwitch = "";
  const self: any = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  if (self) {
    const sx = Math.round(Number(at?.x));
    const sy = Math.round(Number(at?.y));
    const x = Number.isFinite(sx) && Number.isFinite(sy) ? sx : self.serverPosition.x;
    const y = Number.isFinite(sx) && Number.isFinite(sy) ? sy : self.serverPosition.y;
    const shown = self.renderPosition ? { x: self.renderPosition.x, y: self.renderPosition.y } : null;
    self.serverPosition.x = x;
    self.serverPosition.y = y;
    self.position.x = x;
    self.position.y = y;
    if (self.renderPosition) {
      self.renderPosition.x = x;
      self.renderPosition.y = y;
    }
    self.moveSamples = seedSamples(x, y, performance.now());
    if (predicting && shown) startEase(self, shown, { x, y }, performance.now());
    else self.handoffWalk = undefined;
  }
  movementAllowed = true;
}

function waitGapDone(done: any) {
  if (gapDoneWait) clearTimeout(gapDoneWait.timer);
  gapDoneWait = {
    data: done,
    timer: setTimeout(() => {
      if (gapDoneWait) settleHandoff(gapDoneWait.data);
    }, GAP_DONE_WAIT_MS),
  };
}

function settleHandoff(data: any) {
  const predicting = getHandoffGap();
  endHandoffGap();
  // The new node's clock reads differently from the old one's: its send times are learned afresh (movementsmoothing.ts).
  resetClockEpoch();
  const self = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
  const x = Math.round(Number(data?.x));
  const y = Math.round(Number(data?.y));
  // Drawn where the client walked the player to: that difference is eased out, not snapped, unless it is large.
  const shown = self?.renderPosition ? { x: self.renderPosition.x, y: self.renderPosition.y } : null;
  if (self && Number.isFinite(x) && Number.isFinite(y)) {
    const moving = getIsKeyPressed() || !!getStickDirection();
    // Weighed against where the node's first echo will be: it makes up the steps it stood through the gap (madeUpPoint).
    const target = madeUpPoint({ x, y }, doneWalk(data?.walk), data?.catchUpMs, speedMultiplierOf(self));
    const keep = planHandoffDone(predicting, moving, self, target, hasAnchor(self.moveSamples)) === "keep";
    self.serverPosition.x = x;
    self.serverPosition.y = y;
    if (keep) {
      self.handoffWalk = undefined;
      self.handoffEase = undefined;
      // No echo may follow (the key was let go at once): the node's point is then taken, eased.
      handoffSettle.arm(self, x, y);
      keptWalkDating.arm(performance.now());
    } else {
      cancelKeptWalk();
      self.position.x = x;
      self.position.y = y;
      if (self.renderPosition) {
        self.renderPosition.x = x;
        self.renderPosition.y = y;
      }
      // Seeded with the point, older than the first echoes, so they are not dropped as older than a frame sample.
      self.moveSamples = seedSamples(x, y, performance.now());
    }
    const paceFrom = planPaceArm(predicting, moving, shown);
    if (paceFrom) handoffPace.arm(performance.now(), paceFrom);
    // A key let go in the gap: the draw goes on to the node's point at the walking pace, not eased.
    const stopFrom = planStopPace(predicting, moving, shown);
    if (stopFrom) {
      handoffPace.arm(performance.now(), stopFrom);
      handoffPace.release();
    }
    // Lower case, as the animation names are built from it; anything but one of the eight directions is ignored.
    const direction = typeof data?.direction === "string" ? data.direction.toLowerCase() : "";
    if (["up", "down", "left", "right", "upleft", "upright", "downleft", "downright"].includes(direction)) {
      self.lastDirection = direction;
    }
    self.lastServerUpdate = performance.now();
    if (!keep && predicting && shown && !stopFrom) startEase(self, shown, { x, y }, performance.now());
    // The walk played here through the gap: the new node's point is taken (eased) when standing, or when it is a jump;
    // a walk going on is checked by its numbered answers.
    if (selfPrediction.active && (!selfPrediction.walking() || Math.hypot(x - selfPrediction.x, y - selfPrediction.y) > TELEPORT_PX)) {
      selfPrediction.place(x, y, performance.now());
    }
  }
  movementAllowed = true;
  const send = doneSend({
    atSwitch: walkDirectionAtSwitch,
    keyPressed: getIsKeyPressed(),
    keyDirection: heldDirection(pressedKeys),
    stick: getStickDirection(),
    facing: doneFacing(data?.direction),
    walkedAtSwitch,
    // The direction the node walks the player in (from an engine that says it); else the facing decides, as before.
    walk: doneWalk(data?.walk),
  });
  if (send.send !== null) sendRequest({ type: "MOVEXY", data: send.send });
  if (send.lastSent !== null) setLastSentDirection(send.lastSent);
  if (send.keyResumed !== null) setDirection(send.keyResumed);
  walkedAtSwitch = false;
  walkDirectionAtSwitch = "";
}

async function switchNode(data: any) {
  const ticket = data?.ticket;
  if (switchingStopped || switchInProgress || isReconnecting || !ticket?.token || !data?.publicHost || !data?.wtPort) return;
  // A handoff is the node following the player across a border: it is not a switch loop, and is not counted.
  const handoff = data?.handoff === true;
  handoffSettle.cancel();
  cancelKeptWalk();
  if (handoff) {
    handoffMarks = { switch_rx: performance.now(), preopened: false };
    if (handoffBegun) handoffGap = handoffGap && data?.resume === true;
    else startHandoffGap(data?.resume === true, data?.report === true, data?.gapUpdates === true);
    handoffBegun = false;
  } else {
    handoffMarks = null;
    endHandoffGap();
  }
  if (!handoff) {
    const switches = switchCount();
    if (switches >= SWITCH_LOOP_LIMIT) {
      stopSwitching();
      return;
    }
    saveSwitchCount(switches + 1);
    // A plain switch is a full login, even when an earlier resumed handoff never finished.
    handoffResume = false;
    resetClockEpoch();
  } else {
    handoffResume = data?.resume === true;
    // The old node no longer takes moves; the new one lets the player move at HANDOFF_DONE (or after LOAD_MAP).
    movementAllowed = false;
  }
  switchInProgress = true;
  switchesStarted++;

  // Nothing more is sent to or read from the node being left.
  leftBySwitch.add(socket);
  closeHandled = true;
  transportReady = false;
  streamWriter = null;
  streamReader = null;
  try {
    socket.close({ closeCode: 0, reason: "switch" });
  } catch {
    // Already closed by the node.
  }

  // The ticket in the packet is for the next node: no new one is asked of the gateway.
  connectionToken = ticket;
  let failed = false;
  try {
    const opened = await transportForSwitch({ publicHost: data.publicHost, port: data.port, wtPort: data.wtPort, useSSL: data.useSSL }, handoff);
    const next = opened.transport;
    if (handoffMarks) handoffMarks.preopened = opened.used;
    socket = next;
    // A node that refuses the ticket closes the session: that ends the switch at once, not at the auth timeout.
    const closedFirst = next.closed.then(
      () => { throw new Error("The next node closed the session"); },
      () => { throw new Error("The next node closed the session"); },
    );
    closedFirst.catch(() => {});
    await Promise.race([setupTransport(opened.stream), closedFirst]);
  } catch (error: any) {
    console.error("Switching to the next node failed:", error?.name, error?.message ?? error);
    failed = true;
  } finally {
    switchInProgress = false;
  }

  if (failed) {
    endHandoffGap();
    handoffMarks = null;
    // The usual way back in, with a new ticket from the gateway.
    closeHandled = true;
    transportReady = false;
    try {
      socket.close();
    } catch {
      // Never opened, or already closed.
    }
    // The way back in is a full login: nothing is resumed.
    handoffResume = false;
    await reconnectOrNotify(1000);
  }
}

async function handleSocketClose(info: any) {

  if (closeHandled) return;
  closeHandled = true;
  handoffSettle.cancel();
  cancelKeptWalk();
  endHandoffGap();
  closePreOpened(preOpened);
  // The node ends a duel when one of its two is gone: its ground, flag and button do not stay while the page reconnects.
  clearDuel();

  progressBarContainer.style.display = "none";

  const rawCode = info?.closeCode ?? 1;
  const parsed = decodeCloseReason(info?.reason || "");
  // The node closed after a logout whose LOGOUT_DONE was not read: the close can overtake it.
  const loggedOutBy = logoutCloseMode(parsed.reason);
  if (loggedOutBy) {
    loggedOut(loggedOutBy);
    return;
  }
  const displayCode = parsed.code !== 0 && parsed.code !== 1 ? parsed.code : rawCode;
  const wasUnexpected = rawCode !== 0;

  // The node closed for a SWITCH that is not read yet: the switch connects again. Without one, it is a lost connection.
  if (parsed.reason === "switch") {
    const switchesBefore = switchesStarted;
    const deadline = Date.now() + SWITCH_PACKET_WAIT_MS;
    while (switchesStarted === switchesBefore && !switchingStopped && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // A switch loop (stopSwitching) has already shown its error.
    if (switchesStarted === switchesBefore && !switchingStopped) await reconnectOrNotify(displayCode);
    return;
  }

  if (wasUnexpected && config.GATEWAY_ENABLED === 'true') {
    await attemptReconnect(displayCode);
  } else {
    showNotification(
      `You have been disconnected from the server: ${displayCode}`,
      false,
      true
    );
  }
}

/** What is on the map, which the node sends again after a LOAD_MAP: creatures, NPCs, nodes, projectiles and zones. */
function clearMapEntities(): void {
  if (cache?.pendingPlayers) cache.pendingPlayers.clear();
  clearCreatures();
  clearGatherNodes();
  clearFishing();
  closeTimingBar();
  clearFootprints();
  if (cache?.npcs) cache.npcs = [];
  walkedBeforeMade.clear();
  if (cache?.projectiles) cache.projectiles = [];
  cache.activeGroundAoeZones = {};
  clearSolids();
  raiseGates();
  cache.groundAoeCastingPreviews = {};
  cache.groundTargetingSpell = null;
  document.body.style.cursor = '';
}

/** A reconnect logging in again on this page: its LOAD_MAP is quiet (no loading screen, no fade). */
let reconnectingInPlace = false;

async function attemptReconnect(displayCode: number) {
  // A restart or deploy takes minutes: the client keeps trying for a while (reconnect.ts), not for a fixed count.
  const lostAt = Date.now();
  for (let attempt = 1; keepReconnecting(lostAt, Date.now()); attempt++) {
    reconnectAttempts = attempt;

    showNotification(
      `Connection lost (${displayCode}). Reconnecting (attempt ${attempt})...`,
      false,
      false
    );

    await new Promise((resolve) => setTimeout(resolve, reconnectDelay(attempt)));

    try {
      // Back in place: the login comes again on this page, and its map loads without the loading screen (LOAD_MAP).
      (window as any).__suppressLoadingScreen = true;
      reconnectingInPlace = true;
      await initializeSocket();
      reconnectAttempts = 0;
      // The servers were updated meanwhile: this page would go on as it was, and may not understand the new server.
      if (await hasNewerClient()) {
        window.location.reload();
        return;
      }
      clearStandingNotifications();
      showNotification("Reconnected.", true, false);
      return;
    } catch (error) {
      reconnectingInPlace = false;
      // Retry after the next delay
    }
  }

  showNotification(
    `Failed to reconnect. Please refresh the page.`,
    false,
    true
  );
}

// A switch that did not happen: reconnecting through the gateway where it is enabled, as for any lost connection.
async function reconnectOrNotify(displayCode: number) {
  if (config.GATEWAY_ENABLED === 'true') {
    await attemptReconnect(displayCode);
  } else {
    showNotification(
      `You have been disconnected from the server: ${displayCode}`,
      false,
      true
    );
  }
}

async function handleLoadPlayersPacket(data: any) {

  if (loadPlayersProcessing) {
    loadPlayersQueue.push(data);
    return;
  }

  loadPlayersProcessing = true;

  try {

    if (!sessionActive || !cachedPlayerId) {
      return;
    }

    await isLoaded();
    if (!data) {
      return;
    }

    const players = data.players || data;
    snapshotRevision = data.snapshotRevision ?? null;

    const playerArray = Array.isArray(players) ? players : [];
    // those a portal just put here walk out of it; any other is just there (portaltransit.ts)
    if (playerArray.some((p: any) => p?.arrived)) {
      const { transit } = await import("./portaltransit.js");
      for (const p of playerArray) if (p?.arrived && String(p.id) !== String(cachedPlayerId)) transit.cameThrough(String(p.id), performance.now());
    }

    for (const player of playerArray) {
      handoffHeld?.seenPlayers.add(player.id);
      const existingByUsername = Array.from(cache.players).find(
        (p) => sameName(p.username, player.username) && p.userid === player.userid
      );

      const existingInPending = cache.pendingPlayers?.get(player.id);

      if (!existingByUsername && !existingInPending) {
        await createPlayer(player);
      } else if (existingByUsername) {
        // Update stealth state for existing players (fixes admin unstealth visibility issue)
        existingByUsername.isStealth = player.isStealth;
        existingByUsername.combat = !!player.combat;
        existingByUsername.bodySize = player.bodySize;
      }
    }

    snapshotApplied = true;

    if (pendingMovements.length > 0) {
      for (const movement of pendingMovements) {
        const player = Array.from(cache.players).find(
          (p) => p.id === movement.id
        );
        if (player && movement._data) {
          const px = Math.round(movement._data.x);
          const py = Math.round(movement._data.y);
          player.position.x = px;
          player.position.y = py;
          player.serverPosition.x = px;
          player.serverPosition.y = py;
          player.renderPosition.x = px;
          player.renderPosition.y = py;
          if (movement._data.dr) {
            player.lastDirection = movement._data.dr;
          }
        }
      }
      pendingMovements = [];
      pendingSpriteAnimations = [];
    }

    const bufferedAnimations = animationUpdateBuffer
      .filter(update => snapshotRevision === null || update.revision > snapshotRevision)
      .sort((a, b) => a.revision - b.revision);

    for (const update of bufferedAnimations) {
      const player = Array.from(cache.players).find(p => p.id === update.id);
      if (player) {
        try {
          let apng: any;
          const cachedData = cache.animations.get(update.name);

          if (cachedData instanceof Uint8Array) {
            apng = parseAPNG(cachedData);
          } else {

            const dbData = await getAnimationFromDB(update.name);
            if (dbData) {
              cache.animations.set(update.name, dbData);
              apng = parseAPNG(dbData);
            } else {

              //@ts-expect-error - Imported via HTML
              const inflated = pako.inflate(new Uint8Array(update.data.data));
              if (inflated) {
                cache.animations.set(update.name, inflated);
                await saveAnimationToDB(update.name, inflated);
                apng = parseAPNG(inflated);
              }
            }
          }

          if (!(apng instanceof Error)) {

            if (apng.frames && apng.frames.length > 0) {
              apng.frames.forEach((frame: any) => frame.createImage());
              await Promise.all(
                apng.frames.map((frame: any) => {
                  return new Promise<void>((resolve) => {
                    if (frame.imageElement?.complete) {
                      resolve();
                    } else if (frame.imageElement) {
                      frame.imageElement.onload = () => resolve();
                      frame.imageElement.onerror = () => resolve();
                    } else {
                      resolve();
                    }
                  });
                })
              );
            }

            player.animation = {
              frames: apng.frames,
              currentFrame: 0,
              lastFrameTime: performance.now(),
            };
          }
        } catch (error) {
          console.error("Error handling sprite sheet animation update:", error);
        }
      }
    }

    animationUpdateBuffer = [];

    for (const anim of pendingSpriteAnimations) {
      const player = Array.from(cache.players).find((p: any) => p.id === anim.id);
      if (player) {
        if (typeof anim.mounted === "boolean") player.mounted = anim.mounted;
        try {
          const { initializeLayeredAnimation, changeLayeredAnimation, wornExtras } = await import('./layeredAnimation.js');
          let animationState = anim.animationState || 'idle';
          if (animationState.includes('_')) {
            player.lastDirection = animationState.split('_')[1];
          } else {
            animationState = `${animationState}_${player.lastDirection}`;
          }
          const hasExisting = player.layeredAnimation;
          const spriteSheetsChanged = layerSheetsChanged(player.layeredAnimation, anim);
          if (!hasExisting || spriteSheetsChanged) {
            player.layeredAnimation = await initializeLayeredAnimation(
              anim.mountSprite || null,
              anim.bodySprite || null,
              anim.headSprite || null,
              anim.armorHelmetSprite || null,
              anim.armorShoulderguardsSprite || null,
              anim.armorNeckSprite || null,
              anim.armorHandsSprite || null,
              anim.armorChestSprite || null,
              anim.armorFeetSprite || null,
              anim.armorLegsSprite || null,
              anim.armorWeaponSprite || null,
              animationState,
              wornExtras(anim)
            );
          } else if (player.layeredAnimation) {
            changeLayeredAnimation(player.layeredAnimation, animationState);
          }
        } catch (error) {
          console.error("Error handling buffered sprite sheet animation:", error);
        }
      }
    }
    pendingSpriteAnimations = [];
  } finally {

    loadPlayersProcessing = false;

    if (loadPlayersQueue.length > 0) {
      const queuedData = loadPlayersQueue.shift();

      setTimeout(() => {
        handleLoadPlayersPacket(queuedData);
      }, 0);
    }
  }
}

async function resetDeathAnimation(target: any): Promise<void> {
  if (!target) return;
  try {
    target.mounted = false;
    target.mount_type = null;
    target.castingSpell = null;
    target.castingInterrupted = false;
    if (target.layeredAnimation) {
      target.layeredAnimation.layers.mount = null;
      const { changeLayeredAnimation } = await import("./layeredAnimation.js");
      const rawDir = String(target.lastDirection || target.location?.position?.direction || "down").toLowerCase();
      const dirs = ["up", "down", "left", "right", "upleft", "upright", "downleft", "downright"];
      await changeLayeredAnimation(target.layeredAnimation, `idle_${dirs.includes(rawDir) ? rawDir : "down"}`);
    }
  } catch (e) {
    console.error("[death] animation reset failed:", e);
  }
}

function decodeIncomingBytes(bytes: Uint8Array): { type: string; data: any; envelope: any } {
  const FIRST_BYTE = bytes[0];

  if (FIRST_BYTE === 0x01) {
    return { type: "BATCH_MOVEXY", data: bytes, envelope: null };
  } else if (FIRST_BYTE === 0x02) {
    return { type: "MOVEXY", data: bytes, envelope: null };
  } else if (FIRST_BYTE === CREATURE_MOVE_HEADER) {
    // Binary creature moves: the same entries as the JSON packet, handled by its case.
    return { type: "CREATURE_MOVE", data: { c: decodeCreatureMoves(bytes) }, envelope: null };
  } else if (FIRST_BYTE === POSE_DATAGRAM_HEADER) {
    // Viewer pose changes by datagram: the bytes go to applyPoseDatagram as they are.
    return { type: "SPRITE_SHEET_POSE_DATAGRAM", data: bytes, envelope: null };
  }

  try {
    const decoded = JSON.parse(packet.decode(bytes));
    return { type: decoded["type"], data: decoded["data"], envelope: decoded };
  } catch {
    return { type: "UNKNOWN_FRAME", data: null, envelope: null };
  }
}

async function receiveLoop() {
  // This session's stream: after a SWITCH the module's reader is the next node's, and this loop ends.
  const reader = streamReader;
  const decoder = streamDecoder;
  if (!reader) return;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      const frames = decoder.push(new Uint8Array(value));
      for (const frame of frames) {
        if (reader !== streamReader) return;
        try {
          const decoded = decodeIncomingBytes(frame);
          netStats.received(frame.byteLength, "stream");
          await dispatchMessage(decoded.type, decoded.data, frame, decoded.envelope);
        } catch (error) {
          if (!closeHandled) {
            console.error("Error dispatching stream frame:", error);
          }
        }
      }
    }
  } catch {
    // Expected on session close (e.g. logout or server shutdown)
  }
}

async function receiveDatagrams() {
  const transport = socket;
  try {
    const reader = transport.datagrams.readable.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      // Left by a SWITCH: the next node's datagrams are read by its own loop.
      if (transport !== socket) break;

      const bytes = new Uint8Array(value);
      try {
        const decoded = decodeIncomingBytes(bytes);
        netStats.received(bytes.byteLength, "datagram");
        await dispatchMessage(decoded.type, decoded.data, bytes, decoded.envelope);
      } catch (error) {
        if (!closeHandled) {
          console.error("Error dispatching datagram:", error);
        }
      }
    }
  } catch {
    // Expected on session close (e.g. logout or server shutdown)
  }
}

async function dispatchMessage(type: string, data: any, bytes: Uint8Array, envelope?: any) {

  switch (type) {
    case "AUTH_CONNECT_SUCCESS": {
      if (pendingAuthResolve) {
        const resolve = pendingAuthResolve;
        pendingAuthResolve = null;
        resolve();
      }
      break;
    }
    case "SERVER_TIME": {
      if (!data) return;
      updateTime(data, envelope?.utcOffset, inHandoffWindow());
      // Read late while the game loads: the server is asked the time as well (serverclock.ts).
      keepAskingTime((question) => sendRequest({ type: "PING", data: question }));
      break;
    }
    case "EDITOR_TILE_EDIT": {
      (window as any).tileEditor?.applyRemoteEdits(data);
      break;
    }
    case "EDITOR_LAYER_LOCK": {
      (window as any).tileEditor?.applyRemoteLayerLock(data);
      break;
    }
    case "EDITOR_SYNC_READY": {
      (window as any).tileEditor?.onSyncReady();
      break;
    }
    case "MAP_OBJECT_OPTIONS_DATA": {
      (window as any).tileEditor?.mapObjectOptionsData(data);
      break;
    }
    case "MAP_SAVE_RESULT": {
      // The answer to the map editor's SAVE_MAP: its unsaved marks clear only when the save worked
      (window as any).tileEditor?.mapSaveResult(data);
      break;
    }
    case "CREATE_MAP_FAILED": {
      // The map editor's New map was refused: its window shows why (the notice in the game says it too)
      (window as any).tileEditor?.createMapFailed(String(data?.message ?? ""));
      break;
    }
    case "TILE_FOOTPRINTS": {
      // The footprints set in the map editor's Footprints tab, all of them: at login and after someone saved (footprints.ts)
      setTileFootprints(data?.tilesets);
      break;
    }
    case "TILE_WAVES": {
      // The waving tiles set in the map editor's Wave tab, all of them: at login and after someone saved (tilewaves.ts)
      setTileWaves(data?.tilesets);
      break;
    }
    case "TILE_SNOW": {
      // The tiles snow settles on, set in the map editor's Snow tab, all of them: at login and after someone saved (snowcover.ts)
      setTileSnow(data?.tilesets, data?.footstep);
      break;
    }
    case "TILE_REFLECT": {
      // The tiles that reflect, set in the map editor's Reflect tab, all of them: at login and after someone saved (reflection.ts)
      setTileReflect(data?.tilesets);
      break;
    }
    case "TILE_SOUNDS": {
      // The footstep sounds set in the map editor's Sounds tab, all of them, after someone saved (tilesounds.ts)
      setTileSounds(data?.tilesets);
      break;
    }
    case "CAST_SPELL": {
      if (!data || !data.spell || (!data.time && data.time !== 0) || !data.id) return;
      castSpell(data.id, data.spell, data.time);
      if (data.id === cachedPlayerId && data.spell !== "interrupted") {
        startSpellCooldown(data.spell);
        const lp = Array.from(cache.players).find(p => p.id === cachedPlayerId);
        if (lp) lp._lastCastSpellName = data.spell;
      }
      if (data.id === cachedPlayerId && data.spell === "interrupted") {
        const lp = Array.from(cache.players).find(p => p.id === cachedPlayerId);
        if (lp && lp._lastCastSpellName && spellCooldowns) {
          const spName = lp._lastCastSpellName;
          spellCooldowns.delete(spName);
          lp._lastCastSpellName = undefined;
          hotbarSlots.forEach((slot: any) => {
            if (slot.dataset.spellName === spName) {
              const overlay = slot.querySelector(".cooldown-overlay");
              if (overlay) overlay.remove();
            }
          });
          const spellGrid = spellBookUI.querySelector("#grid");
          if (spellGrid) {
            spellGrid.querySelectorAll(".slot").forEach((slot: any) => {
              if (slot.dataset.spellName === spName) {
                const overlay = slot.querySelector(".cooldown-overlay");
                if (overlay) overlay.remove();
              }
            });
          }
        }
      }
      break;
    }
    case "GROUND_AOE_CASTING": {
      if (!data || !data.casterId) break;
      cache.groundAoeCastingPreviews[data.casterId] = {
        x: data.x,
        y: data.y,
        radius: data.radius,
        spell: data.spell,
        casterId: data.casterId,
        castTime: data.castTime,
        startTime: performance.now(),
      };
      break;
    }
    case "GROUND_AOE_SPAWN": {
      if (!data || !data.id) break;
      const drift = data.drift ? { x: Number(data.drift.x) || 0, y: Number(data.drift.y) || 0 } : null;
      const there = cache.activeGroundAoeZones[data.id];
      // (one that drifts and turns: only its place and its way are new)
      if (there && (drift || there.drift)) {
        Object.assign(there, { x: data.x, y: data.y, drift });
        break;
      }
      cache.activeGroundAoeZones[data.id] = {
        id: data.id,
        spell: data.spell,
        casterId: data.casterId,
        casterUsername: data.casterUsername,
        x: data.x,
        y: data.y,
        radius: data.radius,
        duration: data.duration,
        damageType: data.damageType,
        particles: spellParticles(data.particles),
        follows: !!data.follows,
        drift,
        solid: Number(data.solid) || 0,
        createdAt: performance.now(),
      };
      if (Number(data.solid) > 0) raiseSolid(String(data.id), Number(data.x), Number(data.y), Number(data.solid));
      delete cache.groundAoeCastingPreviews[data.casterId];
      break;
    }
    case "GROUND_AOE_DESPAWN": {
      if (!data || !data.id) break;
      delete cache.activeGroundAoeZones[data.id];
      lowerSolid(String(data.id));
      // Also remove matching casting preview
      for (const key in cache.groundAoeCastingPreviews) {
        if (cache.groundAoeCastingPreviews[key].casterId + "_casting" === data.id ||
            key === data.id) {
          delete cache.groundAoeCastingPreviews[key];
        }
      }
      break;
    }
    case "SPELL_LOCKOUT": {
      const duration = Number(data?.duration) || 0;
      if (duration > 0) {
        startSpellLockout(duration);
      }
      break;
    }
    case "PROJECTILE": {
      dispatchProjectileData(data, performance.now() + PENDING_PROJECTILE_TTL_MS);
      break;
    }
    case "WEATHER": {
      if (!data || !data.weather) return;
      // the snow settled on the world, as the server keeps it (snowcover.ts)
      seedSnowCover(data.snow, performance.now());
      lastWeather = data;
      if ((window as any).__pendingWeather !== undefined) {
        (window as any).__pendingWeather = data;
        break;
      }
      // The node that took the player over repeats the weather the client shows: nothing to apply or redraw.
      if (skipSameWeather(appliedWeatherKey, data, inHandoffWindow())) break;
      appliedWeatherKey = weatherKey(data);
      if (holdWeather(data)) break;
      setHasWeather(true);
      setWeatherType(data.weather);
      setStormAmbience(data.weather === "thunderstorm", data.weatherData?.ambience);
      setDarknessAmbience(data.weather === "darkness", data.weatherData?.ambience);
      setWeatherData(data.weatherData ?? null);
      break;
    }
    case "CHANGE_WEATHER": {
      if (!data || !data.weather) return;
      seedSnowCover(data.snow, performance.now());
      lastWeather = data;
      appliedWeatherKey = weatherKey(data);
      if (holdWeather(data)) break;
      // Applied at once: the rain, snow and clouds ease from what is falling to the new weather (weather.ts), so the
      // weather layer is not blinked out and back in.
      setHasWeather(true);
      setWeatherType(data.weather);
      setStormAmbience(data.weather === "thunderstorm", data.weatherData?.ambience);
      setDarknessAmbience(data.weather === "darkness", data.weatherData?.ambience);
      setWeatherData(data.weatherData ?? null);
      break;
    }
    case "LIGHTNING": {
      if (!data || data.x == null || data.y == null) return;
      addLightningStrike(data.x, data.y, data.map);
      break;
    }
    case "TORNADOES": {
      // the tornadoes on a map now, about five times a second while there are any (tornado.ts)
      if (!data) return;
      setTornadoes(data);
      break;
    }
    case "CONSOLE_MESSAGE": {
      if (!data || !data.message) return;
      window.Notify(data.type, data.message);
      break;
    }
    case "TOGGLE_TILE_EDITOR": {

      import('./tileeditor.js').then((module) => {
        module.default.toggle();
      });
      break;
    }
    case "TOGGLE_PARTICLE_EDITOR": {

      import('./particleeditor.js').then((module) => {
        module.default.toggle();
      });
      break;
    }
    case "TOGGLE_NPC_EDITOR": {

      import('./npceditor.js').then((module) => {
        module.default.toggle();
      });
      break;
    }
    case "NPC_LIST": {
      const npcRows = data?.data ?? data;
      const questList = envelope?.quests ?? (data as any)?.quests;
      const spriteSheets = envelope?.spriteSheets ?? (data as any)?.spriteSheets;
      const icons = envelope?.icons ?? (data as any)?.icons;
      // The items there are, for picking what a vendor stocks.
      const items = envelope?.items ?? (data as any)?.items;
      // The professions there are, for picking what a trainer teaches.
      const professions = envelope?.professions ?? (data as any)?.professions;

      if ((window as any).npcEditor && (window as any).npcEditor.setNpcs) {
        (window as any).npcEditor.setNpcs(npcRows, questList, { spriteSheets, icons, items, professions });
      } else {
        import('./npceditor.js').then((module) => {
          if (module.default && module.default.setNpcs) {
            module.default.setNpcs(npcRows, questList, { spriteSheets, icons, items, professions });
          }
        });
      }
      break;
    }
    case "NPC_WALK": {
      // A walking NPC stopped for a player who talked to it, or walks on (npcwalking.ts).
      if (!Number.isFinite(Number(data?.progress)) || !Number.isFinite(Number(data?.at))) break;
      const anchor: WalkAnchor = { progress: Number(data.progress), at: Number(data.at), ...(typeof data.face === "string" ? { face: data.face } : {}) };
      const walked = (cache.npcs || []).find((n: any) => Number(n.id) === Number(data.id));
      if (walked) walked.walkAnchor = anchor;
      // Sent but not made yet (NPCs wait for the game to load): it is made where it stopped since.
      else walkedBeforeMade.set(Number(data.id), anchor);
      break;
    }
    case "NPC_UPDATED": {

      const updatedNpc = data.data ?? data;
      // Update live game world NPC
      const cachedNpcs = cache.npcs || [];
      let existingIdx = cachedNpcs.findIndex((n: any) => n.id === updatedNpc.id);
      if (existingIdx < 0) {
        const placeholderIdx = cachedNpcs.findIndex((n: any) => n.id === null);
        if (placeholderIdx >= 0) {
          cachedNpcs[placeholderIdx].id = updatedNpc.id;
          existingIdx = placeholderIdx;
        }
      }
      if (existingIdx >= 0) {
        // Update position and properties on the existing live NPC object
        const liveNpc = cachedNpcs[existingIdx];
        if (updatedNpc.position) {
          liveNpc.position = {
            x: updatedNpc.position.x,
            y: updatedNpc.position.y,
          };
        }
        if (updatedNpc.name !== undefined) liveNpc.name = updatedNpc.name || "";
        if (updatedNpc.subname !== undefined) liveNpc.subname = updatedNpc.subname || "";
        if (updatedNpc.dialog !== undefined) liveNpc.dialog = updatedNpc.dialog || "";
        if (updatedNpc.gossip !== undefined) {
          liveNpc.gossip = updatedNpc.gossip || "";
          // Fresh gossip data stops the chain until spoken to again.
          liveNpc.gossipActive = false;
          liveNpc.gossipIndex = undefined;
          liveNpc.gossipUntil = 0;
          liveNpc.gossipReturnTo = undefined;
        }
        if (updatedNpc.hidden !== undefined) liveNpc.hidden = updatedNpc.hidden;
        // The path it walks, and where on it it is.
        if (updatedNpc.walk !== undefined) {
          liveNpc.walk = walkOf(updatedNpc.walk, updatedNpc.map);
          if (!liveNpc.walk) liveNpc.away = false;
          liveNpc.walkAnchor = updatedNpc.walkAnchor ?? null;
        }
        // Stock that was just given or taken away in the editor makes it a vendor, or no longer one.
        if (updatedNpc.vendor !== undefined || updatedNpc.vendor_items !== undefined) liveNpc.vendor = sellsThings(updatedNpc);
        // The same for an inn it was just given, or no longer keeps.
        if (updatedNpc.innkeeper !== undefined) liveNpc.innkeeper = updatedNpc.innkeeper === true;
        // And for an auction house.
        if (updatedNpc.auctioneer !== undefined) liveNpc.auctioneer = updatedNpc.auctioneer === true;
        // And for what it teaches.
        if (updatedNpc.trainer !== undefined || updatedNpc.trainer_profession !== undefined) liveNpc.trainer = trainsPlayers(updatedNpc);
        // What it plays, if it is a sound NPC (npcsounds.ts).
        if (updatedNpc.sound_npc !== undefined) {
          liveNpc.sound_npc = updatedNpc.sound_npc === true;
          liveNpc.sound = updatedNpc.sound ?? null;
          liveNpc.sound_radius = Number(updatedNpc.sound_radius) || 0;
        }
        if (updatedNpc.particles !== undefined) liveNpc.particles = resolveParticles(updatedNpc.particles || []);
        if (updatedNpc.quest !== undefined) liveNpc.quest = updatedNpc.quest || null;
        // Update sprite and reinit if changed
        if (updatedNpc.sprite_type !== undefined) {
          liveNpc.sprite_type = updatedNpc.sprite_type;
          liveNpc.spriteLayers = updatedNpc.spriteLayers || null;
          liveNpc.direction = updatedNpc.position?.direction || liveNpc.direction || "down";
          reinitNpcSprite(liveNpc);
        }
        // Reset particle arrays so they re-emit with updated config
        liveNpc.particleArrays = {};
        liveNpc.lastEmitTime = {};
        // Re-run script if it changed
        if (updatedNpc.script !== undefined) {
          liveNpc.script = updatedNpc.script;
          try {
            if (updatedNpc.script) {
              new Function(
                "with(this) { " + decodeURIComponent(updatedNpc.script) + " }"
              ).call(liveNpc);
            }
          } catch (e) {
            console.error("Error re-running NPC script:", e);
          }
        }
      } else {
        // New NPC - spawn it in the game world
        createNPC({
          id: updatedNpc.id,
          name: updatedNpc.name || "",
          subname: updatedNpc.subname || "",
          location: { x: updatedNpc.position?.x ?? 0, y: updatedNpc.position?.y ?? 0, direction: updatedNpc.position?.direction || "down" },
          dialog: updatedNpc.dialog || "",
          gossip: updatedNpc.gossip || "",
          vendor: sellsThings(updatedNpc),
          innkeeper: updatedNpc.innkeeper === true,
          auctioneer: updatedNpc.auctioneer === true,
          trainer: trainsPlayers(updatedNpc),
          sound_npc: updatedNpc.sound_npc === true,
          sound: updatedNpc.sound ?? null,
          sound_radius: updatedNpc.sound_radius ?? 0,
          hidden: updatedNpc.hidden ?? false,
          particles: resolveParticles(updatedNpc.particles || []),
          quest: updatedNpc.quest || null,
          script: updatedNpc.script || "",
          map: updatedNpc.map,
          position: updatedNpc.position,
          walk: updatedNpc.walk ?? null,
          walkAnchor: updatedNpc.walkAnchor ?? null,
          last_updated: updatedNpc.last_updated,
          sprite_type: updatedNpc.sprite_type || 'none',
          spriteLayers: updatedNpc.spriteLayers || null,
        });
      }
      // Notify editor
      if ((window as any).npcEditor && (window as any).npcEditor.handleNpcUpdated) {
        (window as any).npcEditor.handleNpcUpdated(updatedNpc);
      }
      break;
    }
    case "NPC_REMOVED": {

      const removedId = (data.data ?? data)?.id;
      if (removedId != null) {
        // Remove from live game world
        const idx = cache.npcs ? cache.npcs.findIndex((n: any) => n.id === removedId) : -1;
        if (idx >= 0) {
          cache.npcs.splice(idx, 1);
        }
        // Notify editor
        if ((window as any).npcEditor && (window as any).npcEditor.handleNpcRemoved) {
          (window as any).npcEditor.handleNpcRemoved(removedId);
        }
      }
      break;
    }
    case "PARTICLE_LIST": {

      // Store particles in the global registry used to resolve particle names
      const particleListData = Array.isArray(data) ? data : (data.data ?? []);
      particleRegistry.clear();
      particleListData.forEach((p: any) => {
        const name = p.name || p;
        particleRegistry.set(name, p);
      });

      // Try to access globally set instance first
      if ((window as any).particleEditor && (window as any).particleEditor.addParticleListItem) {
        (window as any).particleEditor.addParticleListItem(data);
      } else {
        // Fallback to importing
        import('./particleeditor.js').then((module) => {
          if (module.default && module.default.addParticleListItem) {
            module.default.addParticleListItem(data);
          }
        });
      }
      // Also feed particle names to NPC editor if open
      if ((window as any).npcEditor && (window as any).npcEditor.setParticleOptions) {
        (window as any).npcEditor.setParticleOptions(particleListData);
      }
      break;
    }
    case "TEST_PARTICLE_EVENT": {

      const { testType, particle, position, npcId } = data;

      if (testType === "spawn_at_position" && position) {
        // Spawn particle at player's position
        if ((window as any).currentPlayer) {
          (window as any).currentPlayer.particles = (window as any).currentPlayer.particles || [];
          (window as any).currentPlayer.particles.push(particle);
        }
      } else if (testType === "attach_to_npc" && npcId) {
        // Attach particle to NPC
        if ((window as any).npcs && (window as any).npcs[npcId]) {
          (window as any).npcs[npcId].particles = (window as any).npcs[npcId].particles || [];
          (window as any).npcs[npcId].particles.push(particle);
        }
      } else if (testType === "simulate_weather") {
        // Weather-affected particles test
        if ((window as any).currentPlayer) {
          (window as any).currentPlayer.particles = (window as any).currentPlayer.particles || [];
          (window as any).currentPlayer.particles.push(particle);
        }
      }
      break;
    }
    case "SPELL_PARTICLES": {
      for (const p of Array.isArray(data) ? data : []) if (p?.name) particleRegistry.set(p.name, p);
      break;
    }
    case "PARTICLE_UPDATED": {
      // Update particle definitions in all NPCs that use this particle
      const updatedParticle = data as any;
      if (!updatedParticle.name) break;
      // NPCs that arrive later (chunk streaming, map changes) resolve their particles from the registry: keep it current
      particleRegistry.set(updatedParticle.name, updatedParticle);

      // Get NPCs from cache instead of window object
      const npcs = cache.npcs || [];

      // Iterate through all NPCs and update matching particles
      for (const npc of npcs) {
        if (npc.particles && Array.isArray(npc.particles)) {
          // Find and update particles with matching name
          for (let i = 0; i < npc.particles.length; i++) {
            if (npc.particles[i].name === updatedParticle.name) {
              npc.particles[i] = {
                ...updatedParticle,
                currentLife: null,
                initialVelocity: null
              };

              // Clear NPC's internal particle tracking so it emits fresh particles
              if (npc.particleArrays && npc.particleArrays[updatedParticle.name]) {
                npc.particleArrays[updatedParticle.name] = [];
              }
              if (npc.lastEmitTime && npc.lastEmitTime[updatedParticle.name] !== undefined) {
                delete npc.lastEmitTime[updatedParticle.name];
              }
            }
          }
        }
      }
      break;
    }
    case "RELOAD_CHUNKS": {

      if (window.mapData && window.mapData.loadedChunks) {
        const chunksToReload: Array<{x: number, y: number}> = [];
        window.mapData.loadedChunks.forEach((chunk: any, _key: string) => {
          chunksToReload.push({ x: chunk.chunkX, y: chunk.chunkY });
        });

        window.mapData.loadedChunks.clear();

        chunksToReload.forEach(async (pos) => {
          await window.mapData.requestChunk(pos.x, pos.y);
        });
      }
      break;
    }
    case "UPDATE_CHUNKS": {
      // Refresh the saved chunks for other players (bounds are handled by MAP_REBASE).
      if (window.mapData && window.mapData.loadedChunks && data) {
        const payload = data as any;
        const chunksToUpdate = (Array.isArray(payload) ? payload : (payload.chunks || [])) as Array<{chunkX: number, chunkY: number}>;
        import("./map.js").then(async ({ clearChunkFromCache }) => {
          for (const chunkCoord of chunksToUpdate) {
            const chunkKey = `${chunkCoord.chunkX}-${chunkCoord.chunkY}`;
            await clearChunkFromCache(window.mapData.name, chunkCoord.chunkX, chunkCoord.chunkY);
            if (window.mapData.loadedChunks.has(chunkKey)) {
              window.mapData.loadedChunks.delete(chunkKey);
              window.mapData.requestChunk(chunkCoord.chunkX, chunkCoord.chunkY);
            }
          }
        });
      }
      break;
    }
    case "MAP_REBASE": {
      if (window.mapData && data) {
        const shiftX = Number(data.shiftX) || 0;
        const shiftY = Number(data.shiftY) || 0;
        const cs = window.mapData.chunkSize;
        if (data.width) window.mapData.width = data.width;
        if (data.height) window.mapData.height = data.height;
        window.mapData.chunksX = Math.ceil(window.mapData.width / cs);
        window.mapData.chunksY = Math.ceil(window.mapData.height / cs);
        window.mapData.minTileX = 0;
        window.mapData.minTileY = 0;
        window.mapData.minChunkX = 0;
        window.mapData.minChunkY = 0;

        if (shiftX !== 0 || shiftY !== 0) {
          // Origin re-based: shift cached render positions + view, re-fetch chunks.
          const shiftEntity = (e: any) => {
            if (e?.position) { e.position.x += shiftX; e.position.y += shiftY; }
            if (e?.renderPosition) { e.renderPosition.x += shiftX; e.renderPosition.y += shiftY; }
            if (e?.serverPosition) { e.serverPosition.x += shiftX; e.serverPosition.y += shiftY; }
          };
          cache.players.forEach(shiftEntity);
          cache.npcs.forEach(shiftEntity);

          import("./renderer.js").then(({ panEditorCamera }) => {
            if ((window as any).tileEditor?.isActive) panEditorCamera(shiftX, shiftY);
          });

          import("./map.js").then(async ({ clearMapCache }) => {
            await clearMapCache(window.mapData.name).catch(() => {});
            window.mapData.loadedChunks.clear();
          });
        } else {
          const keys = Array.from(window.mapData.loadedChunks.keys()) as string[];
          for (const key of keys) {
            const chunk = window.mapData.loadedChunks.get(key);
            if (!chunk) continue;
            if (chunk.chunkX < 0 || chunk.chunkY < 0 || chunk.chunkX >= window.mapData.chunksX || chunk.chunkY >= window.mapData.chunksY) {
              window.mapData.loadedChunks.delete(key);
            }
          }
        }
      }
      break;
    }
    case "CHUNK_DATA": {

      if (data && data.chunkX !== undefined && data.chunkY !== undefined) {
        const chunkKey = `${data.chunkX}-${data.chunkY}`;
        const resolver = pendingMapChunkRequests.get(chunkKey);
        if (resolver) {
          resolver.resolve(data);
          pendingMapChunkRequests.delete(chunkKey);
        }
      }
      break;
    }
    case "INVITATION": {

      createInvitationPopup(data);
      break;
    }
    case "BATTLE_STATUS":
    case "BATTLE_OFFER":
    case "BATTLE_STATE":
    case "BATTLE_WAITING":
    case "BATTLE_DETAILS":
    case "BATTLE_MATES":
    case "BATTLE_NEWS":
    case "BATTLE_SCORE":
    case "BATTLE_RESULT": {
      import("./battleground.js").then((m) => m.onBattlePacket(type, data));
      break;
    }
    case "WINDOW_PICTURES": {
      import("./windowpictures.js").then((m) => m.onWindowPictures(data));
      break;
    }
    case "FINDER_STATUS": {
      import("./finder.js").then((m) => m.onFinderStatus(data));
      break;
    }
    case "FINDER_BOARD": {
      import("./finder.js").then((m) => m.onFinderBoard(data));
      break;
    }
    case "FINDER_OFFER": {
      import("./finder.js").then((m) => m.onFinderOffer(data));
      break;
    }
    case "DUNGEON_SETTINGS": {
      onDungeonSettings(data);
      break;
    }
    case "UPDATE_FRIENDS": {
      const currentPlayer = cache.players.size
        ? Array.from(cache.players).find((p) => p.id === cachedPlayerId)
        : null;
      if (currentPlayer) {
        currentPlayer.friends = data.friends || [];
        updateFriendsList(data);
      }
      break;
    }
    case "UPDATE_IGNORES": {
      updateIgnoredList(Array.isArray(data?.ignored) ? data.ignored : []);
      break;
    }
    case "TRADE_STATE": {
      showTrade(data);
      break;
    }
    case "TRADE_CLOSED": {
      closeTrade();
      if (data?.message) showNotification(data.message, true, false);
      break;
    }
    case "DUEL_COUNTDOWN": {
      startDuelCountdown(data);
      break;
    }
    case "DUEL_STARTED": {
      onDuelStarted(data);
      break;
    }
    case "DUEL_ENDED": {
      onDuelEnded(data);
      break;
    }
    case "VENDOR_STOCK": {
      showVendor(data);
      break;
    }
    case "VENDOR_CLOSED": {
      closeVendor();
      if (data?.message) showNotification(data.message, true, false);
      break;
    }
    case "AUCTION_LIST": {
      showAuctionList(data);
      break;
    }
    case "AUCTION_MINE": {
      showAuctionMine(data);
      break;
    }
    case "AUCTION_ANSWER": {
      auctionAnswer(data);
      break;
    }
    case "WORLD_MAP": {
      // What the world map names, and the picture uploaded for it.
      setWorldMap(data);
      break;
    }
    case "PARTY_PLACES": {
      setPartyPlaces(data, performance.now());
      break;
    }
    case "MAILBOXES": {
      // Where the mailboxes of the map are: in front of its inns.
      setMailboxes(data);
      // sent on arriving on a map: the mailbox editor lists the maps visited last
      rememberVisit(data?.map);
      // the mailbox editor, once loaded, draws what it has open over them (mailboxeditor.ts)
      (window as any).mailboxEditorRefresh?.(data);
      break;
    }
    case "CRAFT_STATIONS": {
      // Where the crafting stations of the map stand.
      setCraftStations(data);
      // the profession editor, once loaded, draws what it has open over them (professioneditor.ts)
      (window as any).professionEditorRefresh?.(data);
      break;
    }
    case "CRAFT_RECIPES": {
      showCraftRecipes(data);
      break;
    }
    case "CRAFT_RESULT": {
      craftResult(data);
      break;
    }
    case "CRAFT_PROGRESS": {
      craftProgress(data);
      break;
    }
    case "PROFESSIONS": {
      setProfessions(data);
      break;
    }
    case "TRAINER_OFFERS": {
      showTrainer(data);
      break;
    }
    case "MAIL_INBOX": {
      showMail(data);
      break;
    }
    case "MAIL_SENT": {
      mailSent(data);
      break;
    }
    case "MAIL_NOTICE": {
      setUnreadMail(Number(data?.unread) || 0);
      break;
    }
    case "MAIL_CLOSED": {
      closeMail();
      if (data?.message) showNotification(data.message, true, false);
      break;
    }
    case "ITEM_COOLDOWN": {
      // A cooldown on the player's consumables started, or is still running as they log in.
      if (data) startItemCooldown(data.kind, Number(data.remaining), Number(data.total));
      break;
    }
    case "MAP_MARKERS": {
      // Where the inns, caves and houses of the map are, for the minimap and the world map.
      import("./mapmarkers.js").then((m) => m.setMapMarkers(data));
      break;
    }
    case "SPELL_COOLDOWN": {
      // A cooldown of one spell is not what its cast said: it is ready early, or goes on after that.
      if (!data?.spell) break;
      const left = Number(data.remaining) || 0;
      if (left > 0) startPersistentSpellCooldown(String(data.spell), left);
      else endSpellCooldown(String(data.spell));
      break;
    }
    case "COOLDOWNS_RESET": {
      // An admin ended every cooldown of this player: spells, the spell lockout and items.
      pendingSpellCooldowns = null;
      pendingSpellLockout = 0;
      clearSpellCooldowns();
      clearItemCooldowns();
      break;
    }
    case "UPDATE_ONLINE_STATUS": {
      // The only word on whether a contact is online: one out of sight, on another map or on another node may well be.
      if (data.online) cache.onlinePlayers.add(data.username.toLowerCase());
      else cache.onlinePlayers.delete(data.username.toLowerCase());
      updateFriendOnlineStatus(data.username, data.online);
      updatePartyMemberOnlineStatus(data.username, data.online);
      updateGuildMemberOnlineStatus(data.username, data.online);
      break;
    }
    case "UPDATE_PARTY": {
      cache.partyLeader = data.leader ? String(data.leader).toLowerCase() : null;
      const currentPlayer = cache.players.size
        ? Array.from(cache.players).find((p) => p.id === cachedPlayerId)
        : null;
      if (currentPlayer) {
        currentPlayer.party = data.members || [];
        createPartyUI(currentPlayer.party, Array.from(cache.players));
        import("./finder.js").then((m) => m.finderPartyChanged());
        // (they go by the leader of the party)
        sendRequest({ type: "DUNGEON_SETTINGS", data: null });
      }
      break;
    }
    case "UPDATE_GUILD": {
      const currentPlayer = cache.players.size
        ? Array.from(cache.players).find((p) => p.id === cachedPlayerId)
        : null;
      if (currentPlayer) {
        currentPlayer.guild = data.members || [];
        currentPlayer.guild_name = data.guild_name || null;
        currentPlayer.guild_ranks = data.ranks || [];
        currentPlayer.guild_roster = data.roster || [];
        currentPlayer.guild_motd = data.motd || "";
        currentPlayer.guild_rank = typeof data.my_rank === "number" ? data.my_rank : null;
        createGuildUI(currentPlayer.guild, currentPlayer.guild_name);
      }
      break;
    }
    case "ANIMATION": {
      try {
        if (!data?.name || !data?.data) return;

        if (!snapshotApplied && data.revision !== undefined) {
          animationUpdateBuffer.push({
            id: data.id,
            name: data.name,
            data: data.data,
            revision: data.revision
          });
          break;
        }

        let apng: any;
        const cachedData = cache.animations.get(data.name);

        if (cachedData instanceof Uint8Array) {
          apng = parseAPNG(cachedData);
        } else {

          const dbData = await getAnimationFromDB(data.name);
          if (dbData) {
            cache.animations.set(data.name, dbData);
            apng = parseAPNG(dbData);
          } else {

            //@ts-expect-error - Imported via HTML
            const inflated = pako.inflate(new Uint8Array(data.data.data));
            if (!inflated) {
              return;
            }

            cache.animations.set(data.name, inflated);
            await saveAnimationToDB(data.name, inflated);
            apng = parseAPNG(inflated);
          }
        }

        if (!(apng instanceof Error) && cache.players) {
          const findPlayer = async () => {
            const player = cache.players.size
              ? Array.from(cache.players).find((p) => p.id === data.id)
              : null;
            if (player) {

              if (apng.frames && apng.frames.length > 0) {

                apng.frames.forEach((frame: any) => frame.createImage());

                await Promise.all(
                  apng.frames.map((frame: any) => {
                    return new Promise<void>((resolve) => {
                      if (frame.imageElement?.complete) {
                        resolve();
                      } else if (frame.imageElement) {
                        frame.imageElement.onload = () => resolve();
                        frame.imageElement.onerror = () => resolve();
                      } else {
                        resolve();
                      }
                    });
                  })
                );
              }

              player.animation = {
                frames: apng.frames,
                currentFrame: 0,
                lastFrameTime: performance.now(),
              };
            } else {
              await new Promise((resolve) => setTimeout(resolve, 100));
              await findPlayer();
            }
          };

          findPlayer().catch((err) =>
            console.error("Error finding player for animation update:", err)
          );
        }
      } catch (error) {
        console.error("Error handling animation update:", error);
      }
      break;
    }
    case "SPRITE_SHEET_POSE": {
      try {
        const { changeLayeredAnimation } = await import('./layeredAnimation.js');
        await applyPoseUpdate(cache.players, cache.pendingPlayers, data?.id, data?.animationState, changeLayeredAnimation, data?.poseRev, true);
      } catch (error) {
        console.error("Error handling sprite sheet pose update:", error);
      }
      break;
    }
    case "SPRITE_SHEET_POSE_DATAGRAM": {
      try {
        const { changeLayeredAnimation } = await import('./layeredAnimation.js');
        void applyPoseDatagram(data, cache.players, cache.pendingPlayers, changeLayeredAnimation);
      } catch (error) {
        console.error("Error handling sprite sheet pose datagram:", error);
      }
      break;
    }
    case "SPRITE_SHEET_ANIMATION": {
      try {

        if (!data?.bodySprite && !data?.headSprite && !data?.bodyArmorSprite && !data?.headArmorSprite) {
          return;
        }

        const findPlayer = async () => {

          let player = cache.players.size
            ? Array.from(cache.players).find((p) => p.id === data.id)
            : null;

          if (!player && cache.pendingPlayers) {
            player = cache.pendingPlayers.get(data.id) || null;
          }

          if (!player && !snapshotApplied) {
            pendingSpriteAnimations.push({
              id: data.id,
              animationState: data.animationState,
              bodySprite: data.bodySprite,
              headSprite: data.headSprite,
              mountSprite: data.mountSprite,
              armorHelmetSprite: data.armorHelmetSprite,
              armorShoulderguardsSprite: data.armorShoulderguardsSprite,
              armorNeckSprite: data.armorNeckSprite,
              armorHandsSprite: data.armorHandsSprite,
              armorChestSprite: data.armorChestSprite,
              armorFeetSprite: data.armorFeetSprite,
              armorLegsSprite: data.armorLegsSprite,
              armorWeaponSprite: data.armorWeaponSprite,
              armorOffHandWeaponSprite: data.armorOffHandWeaponSprite, armorBeltSprite: data.armorBeltSprite, armorCapeSprite: data.armorCapeSprite, armorWristguardsSprite: data.armorWristguardsSprite,
              mounted: !!data.mountSprite,
            });
            return;
          }

          if (player) {

            // The engine names the mount sheet exactly while the player is mounted: the walk's speed follows it.
            player.mounted = !!data.mountSprite;
            const poseSeen = poseMark(player, data.poseRev);
            const { initializeLayeredAnimation, changeLayeredAnimation, wornExtras } = await import('./layeredAnimation.js');

            let animationState = sheetPoseState(player, data.poseRev, data.animationState || 'idle');
            // The local player's walk and stand are shown as the walk here has them (a gap's walk, or selfpredict.ts):
            // the server's walk or stand pose comes a trip later and is not put over them. Other poses are taken.
            if (data.id === cachedPlayerId && ((gapReports && getHandoffGap()) || selfPrediction.active)) {
              animationState = keepGapPose(player.layeredAnimation?.currentAnimationName, animationState);
            }

            if (animationState.includes('_')) {
              const direction = animationState.split('_')[1];
              player.lastDirection = direction;
            } else {

              animationState = `${animationState}_${player.lastDirection}`;
            }

            const hasExisting = player.layeredAnimation;
            const spriteSheetsChanged = layerSheetsChanged(player.layeredAnimation, data);

            if (!hasExisting || spriteSheetsChanged) {

              player.layeredAnimation = await initializeLayeredAnimation(
                data.mountSprite || null,
                data.bodySprite || null,
                data.headSprite || null,
                data.armorHelmetSprite || null,
                data.armorShoulderguardsSprite || null,
                data.armorNeckSprite || null,
                data.armorHandsSprite || null,
                data.armorChestSprite || null,
                data.armorFeetSprite || null,
                data.armorLegsSprite || null,
                data.armorWeaponSprite || null,
                animationState,
                wornExtras(data)
              );
            } else {

              if (data.mountSprite && player.layeredAnimation.layers.mount) {
                player.layeredAnimation.layers.mount.spriteSheet = data.mountSprite;
              } else if (!data.mountSprite && player.layeredAnimation.layers.mount) {
                // Player dismounted - remove the mount layer
                player.layeredAnimation.layers.mount = null;
              }
              if (data.bodySprite && player.layeredAnimation.layers.body) {
                player.layeredAnimation.layers.body.spriteSheet = data.bodySprite;
              }
              if (data.headSprite && player.layeredAnimation.layers.head) {
                player.layeredAnimation.layers.head.spriteSheet = data.headSprite;
              }
              if (data.armorHelmetSprite && player.layeredAnimation.layers.armor_helmet) {
                player.layeredAnimation.layers.armor_helmet.spriteSheet = data.armorHelmetSprite;
              }
              if (data.armorShoulderguardsSprite && player.layeredAnimation.layers.armor_shoulderguards) {
                player.layeredAnimation.layers.armor_shoulderguards.spriteSheet = data.armorShoulderguardsSprite;
              }
              if (data.armorNeckSprite && player.layeredAnimation.layers.armor_neck) {
                player.layeredAnimation.layers.armor_neck.spriteSheet = data.armorNeckSprite;
              }
              if (data.armorHandsSprite && player.layeredAnimation.layers.armor_hands) {
                player.layeredAnimation.layers.armor_hands.spriteSheet = data.armorHandsSprite;
              }
              if (data.armorChestSprite && player.layeredAnimation.layers.armor_chest) {
                player.layeredAnimation.layers.armor_chest.spriteSheet = data.armorChestSprite;
              }
              if (data.armorFeetSprite && player.layeredAnimation.layers.armor_feet) {
                player.layeredAnimation.layers.armor_feet.spriteSheet = data.armorFeetSprite;
              }
              if (data.armorLegsSprite && player.layeredAnimation.layers.armor_legs) {
                player.layeredAnimation.layers.armor_legs.spriteSheet = data.armorLegsSprite;
              }
              if (data.armorWeaponSprite && player.layeredAnimation.layers.armor_weapon) {
                player.layeredAnimation.layers.armor_weapon.spriteSheet = data.armorWeaponSprite;
              }

              if (player.layeredAnimation.currentAnimationName !== animationState) {

                await changeLayeredAnimation(player.layeredAnimation, animationState);
              }
            }

            await reapplyPose(player, poseSeen, changeLayeredAnimation);
            player.animation = null;

            if (data.id === cachedPlayerId) {
              setSelfPlayerSpriteLoaded(true);
              noteSelfSpritesChanged(data);
            }

            if (cache.pendingPlayers && cache.pendingPlayers.has(data.id)) {
              cache.pendingPlayers.delete(data.id);
              cache.players.add(player);
            }
          } else {
            await new Promise((resolve) => setTimeout(resolve, 100));
            await findPlayer();
          }
        };

        findPlayer().catch((err) =>
          console.error("Error finding player for sprite sheet animation update:", err)
        );
      } catch (error) {
        console.error("Error handling sprite sheet animation update:", error);
      }
      break;
    }
    case "BATCH_SPRITE_SHEET_ANIMATION": {
      try {

        if (!Array.isArray(data) || data.length === 0) {
          return;
        }

        for (const animationData of data) {

          if (!animationData?.bodySprite && !animationData?.headSprite && !animationData?.bodyArmorSprite && !animationData?.headArmorSprite) {
            continue;
          }

          const player = cache.players.size
            ? Array.from(cache.players).find((p) => p.id === animationData.id)
            : null;

          const pendingPlayer = !player && cache.pendingPlayers
            ? cache.pendingPlayers.get(animationData.id)
            : null;

          const targetPlayer = player || pendingPlayer;

          if (!targetPlayer && !snapshotApplied) {
            pendingSpriteAnimations.push({
              id: animationData.id,
              animationState: animationData.animationState,
              bodySprite: animationData.bodySprite,
              headSprite: animationData.headSprite,
              mountSprite: animationData.mountSprite,
              armorHelmetSprite: animationData.armorHelmetSprite,
              armorShoulderguardsSprite: animationData.armorShoulderguardsSprite,
              armorNeckSprite: animationData.armorNeckSprite,
              armorHandsSprite: animationData.armorHandsSprite,
              armorChestSprite: animationData.armorChestSprite,
              armorFeetSprite: animationData.armorFeetSprite,
              armorLegsSprite: animationData.armorLegsSprite,
              armorWeaponSprite: animationData.armorWeaponSprite,
              armorOffHandWeaponSprite: animationData.armorOffHandWeaponSprite, armorBeltSprite: animationData.armorBeltSprite, armorCapeSprite: animationData.armorCapeSprite, armorWristguardsSprite: animationData.armorWristguardsSprite,
            });
            continue;
          }

          if (targetPlayer) {

            const poseSeen = poseMark(targetPlayer, animationData.poseRev);
            const { initializeLayeredAnimation, changeLayeredAnimation, wornExtras } = await import('./layeredAnimation.js');

            let animationState = sheetPoseState(targetPlayer, animationData.poseRev, animationData.animationState || 'idle');

            if (animationState.includes('_')) {
              const direction = animationState.split('_')[1];
              targetPlayer.lastDirection = direction;
            } else {
              animationState = `${animationState}_${targetPlayer.lastDirection}`;
            }

            const hasExisting = targetPlayer.layeredAnimation;
            const spriteSheetsChanged = layerSheetsChanged(targetPlayer.layeredAnimation, animationData);

            if (!hasExisting || spriteSheetsChanged) {
              targetPlayer.layeredAnimation = await initializeLayeredAnimation(
                animationData.mountSprite || null,
                animationData.bodySprite || null,
                animationData.headSprite || null,
                animationData.armorHelmetSprite || null,
                animationData.armorShoulderguardsSprite || null,
                animationData.armorNeckSprite || null,
                animationData.armorHandsSprite || null,
                animationData.armorChestSprite || null,
                animationData.armorFeetSprite || null,
                animationData.armorLegsSprite || null,
                animationData.armorWeaponSprite || null,
                animationState,
                wornExtras(animationData)
              );
            } else {

              await changeLayeredAnimation(targetPlayer.layeredAnimation, animationState);
            }

            await reapplyPose(targetPlayer, poseSeen, changeLayeredAnimation);

            if (cache.pendingPlayers && cache.pendingPlayers.has(animationData.id)) {
              cache.pendingPlayers.delete(animationData.id);
              cache.players.add(targetPlayer);
            }

            if (animationData.id === cachedPlayerId) {
              noteSelfSpritesChanged(animationData);
            }
          }
        }
      } catch (error) {
        console.error("Error handling sprite sheet animation update:", error);
      }
      break;
    }
    // The login no longer starts with a PING (sendLogin): a PONG starts nothing.
    case "PONG":
      pingMeter.answer(data);
      serverClock.answered(data, envelope?.time);
      break;
    case "CONNECTION_COUNT": {
      onlinecount.textContent = `${data}`;
      break;
    }
    case "SPAWN_PLAYER": {

      if (!sessionActive || !cachedPlayerId) {
        break;
      }

      await isLoaded();
      // one a portal just put here walks out of it; any other is just there (portaltransit.ts)
      if (data?.arrived && String(data.id) !== String(cachedPlayerId)) {
        const { transit } = await import("./portaltransit.js");
        transit.cameThrough(String(data.id), performance.now());
      }

      handoffHeld?.seenPlayers.add(data.id);
      const existingByUsername = Array.from(cache.players).find(
        (p) => sameName(p.username, data.username) && p.userid === data.userid
      );

      const existingInPending = cache.pendingPlayers?.get(data.id);

      if (!existingByUsername && !existingInPending) {
        if (data.id === cachedPlayerId) {
          const pendingWeather = (window as any).__pendingWeather;
          if (pendingWeather !== undefined) {
            if (pendingWeather) {
              setHasWeather(true);
              setWeatherType(pendingWeather.weather);
              setStormAmbience(pendingWeather.weather === "thunderstorm", pendingWeather.weatherData?.ambience);
              setDarknessAmbience(pendingWeather.weather === "darkness", pendingWeather.weatherData?.ambience);
              setWeatherData(pendingWeather.weatherData ?? null);
            }
            delete (window as any).__pendingWeather;
          }
        }
        // (a self spawn through here is consumed too: the guard is for the existing player only)
        if (data.id === cachedPlayerId) lastHandoffDoneAt = null;
        await createPlayer(data);
      } else if (existingByUsername) {
        // Update existing player instead of recreating to avoid duplicates
        const selfSpawn = data.id === cachedPlayerId
          ? planSelfSpawn({
            doneAt: lastHandoffDoneAt,
            now: performance.now(),
            doneMap: lastHandoffDoneMap,
            spawnMap: data.location?.map ?? null,
            position: existingByUsername.position ? { x: existingByUsername.position.x, y: existingByUsername.position.y } : null,
            spawnPoint: data.location ? { x: Number(data.location.x), y: Number(data.location.y) } : null,
            oldSprites: existingByUsername.spriteData,
            newSprites: data.spriteData,
            currentPose: existingByUsername.layeredAnimation?.currentAnimationName,
            lastDirection: existingByUsername.lastDirection,
            moveHeld: getIsKeyPressed() || !!getStickDirection(),
          })
          : { snap: true, rebuild: true, keepPose: null };
        // One-shot: only the first self spawn after HANDOFF_DONE is the handoff's own.
        if (data.id === cachedPlayerId) lastHandoffDoneAt = null;
        Object.assign(existingByUsername, data);
        // (sent only while true: a spawn without it is out of combat)
        existingByUsername.combat = !!data.combat;
        existingByUsername.bodySize = data.bodySize;
        // Update sprite data if provided
        if (data.spriteData) {
          existingByUsername.spriteData = data.spriteData;
          if (data.spriteData.animationState && data.spriteData.animationState.includes('_')) {
            existingByUsername.lastDirection = data.spriteData.animationState.split('_')[1];
          }
          // Re-initialize layered animation for the self-player to ensure armor layers are loaded
          if (data.id === cachedPlayerId && selfSpawn.rebuild) {
            const { initializeLayeredAnimation, changeLayeredAnimation, wornExtras } = await import('./layeredAnimation.js');
            const poseSeen = poseMark(existingByUsername);
            try {
              existingByUsername.layeredAnimation = await initializeLayeredAnimation(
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
                selfSpawn.keepPose || data.spriteData.animationState || 'idle',
                wornExtras(data.spriteData)
              );
              // Right after a handoff the pose from before the rebuild stands; a pose that arrived meanwhile wins.
              await reapplyPose(existingByUsername, poseSeen, changeLayeredAnimation);
            } catch (e) {
              console.error("Error initializing layered animation:", e);
            }
          }
        }
        if (data.location && selfSpawn.snap) {
          existingByUsername.position.x = Math.round(data.location.x);
          existingByUsername.position.y = Math.round(data.location.y);
          existingByUsername.serverPosition.x = Math.round(data.location.x);
          existingByUsername.serverPosition.y = Math.round(data.location.y);
          existingByUsername.renderPosition.x = Math.round(data.location.x);
          existingByUsername.renderPosition.y = Math.round(data.location.y);
        }
        // Sync effects from spawn data when provided (vanish, etc.)
        if (Array.isArray(data.effects) && data.effects.length > 0) {
          const nowMs = Date.now();
          existingByUsername.activeEffects = withEndTimes(data.effects, nowMs, spellParticles);
        }
        if (data.id === cachedPlayerId && loaded) {
          const pendingWeather = (window as any).__pendingWeather;
          if (pendingWeather !== undefined) {
            if (pendingWeather) {
              setHasWeather(true);
              setWeatherType(pendingWeather.weather);
              setStormAmbience(pendingWeather.weather === "thunderstorm", pendingWeather.weatherData?.ambience);
              setDarknessAmbience(pendingWeather.weather === "darkness", pendingWeather.weatherData?.ambience);
              setWeatherData(pendingWeather.weatherData ?? null);
            }
            delete (window as any).__pendingWeather;
          }
          const { setCameraX, setCameraY, getCameraX, getCameraY } = await import('./renderer.js');
          setCameraX(existingByUsername.position.x - window.innerWidth / 2 + 8);
          setCameraY(existingByUsername.position.y - window.innerHeight / 2 + 48);
          window.scrollTo(getCameraX(), getCameraY());
        }
      } else if (existingInPending) {
        Object.assign(existingInPending, data);
        if (data.location) {
          existingInPending.position.x = Math.round(data.location.x);
          existingInPending.position.y = Math.round(data.location.y);
          existingInPending.serverPosition.x = Math.round(data.location.x);
          existingInPending.serverPosition.y = Math.round(data.location.y);
          existingInPending.renderPosition.x = Math.round(data.location.x);
          existingInPending.renderPosition.y = Math.round(data.location.y);
        }
        if (Array.isArray(data.effects) && data.effects.length > 0) {
          const nowMs = Date.now();
          existingInPending.activeEffects = withEndTimes(data.effects, nowMs, spellParticles);
        }
      }

      if (data.id === cachedPlayerId) {
        updateCurrencyDisplay();

        // Relogging while dead: restore the phase from the spawn snapshot.
        if (data.isDead) {
          setSelfDead(true);
        } else if (data.isGhost) {
          setSelfGhost(true);
        } else {
          clearCorpseMarker();
        }
        // A ghost's own Spirit Healer, where it may be resurrected without its body (spirithealer.ts).
        setSpiritHealer(data.isGhost ? data.spiritHealer : null);
        // Ghosts resume with their persisted corpse marker.
        if ((data.isDead || data.isGhost) && data.corpse && typeof data.corpse.x === "number") {
          setCorpseMarker(String(data.corpse.map || ""), data.corpse.x, data.corpse.y);
        }
      }
      break;
    }
    case "RECONNECT": {
      window.location.reload();
      break;
    }
    case "SWITCH": {
      // Not waited for: the next node's packets are read by a new loop while this one ends.
      lastHandoffDoneAt = null;
      lastHandoffDoneStamp = null;
      void switchNode(data);
      break;
    }
    case "HANDOFF_PREPARE": {
      // The player walks toward a border: the next node's session is opened now and idled.
      preOpenNode(data);
      break;
    }
    case "HANDOFF_ABORT": {
      // The handoff will not happen soon: the session opened for it is closed.
      closePreOpened(preOpened);
      break;
    }
    case "HANDOFF_BEGIN": {
      // The node stopped stepping the player for a handoff: the client walks them on from now.
      beginHandoffGap(data);
      break;
    }
    case "HANDOFF_STAY": {
      // The handoff was given up after HANDOFF_BEGIN: the node keeps the player where it stood them.
      stayAfterHandoffBegin(data);
      break;
    }
    case "HANDOFF_DONE": {
      // The new node took the player over with the world as the client has it (cells phase 6).
      clearSwitches();
      handoffResume = false;
      lastHandoffDoneAt = performance.now();
      lastHandoffDoneMap = typeof data?.map === "string" ? data.map : null;
      lastHandoffDoneStamp = performance.now();
      repeatCutsceneState();
      if (handoffMarks) {
        handoffMarks.handoff_done = performance.now();
        // A player who stands has no position to wait for: the line is printed anyway.
        const marks = handoffMarks;
        marks.printTimer = setTimeout(() => { if (handoffMarks === marks) printHandoffMarks(); }, 3000);
      }
      noteGapChange();
      if (gapSeq > 0 && typeof data?.gapSeq === "number" && data.gapSeq < gapSeq && getHandoffGap()) waitGapDone(data);
      else settleHandoff(data);
      // The new node's players, NPCs and gather nodes follow; what it does not send is dropped after a short window.
      startHandoffSweep();
      break;
    }
    case "HANDOFF_GAP_DONE": {
      // The node walked a gap report that came after HANDOFF_DONE: its echoes from before are of the walk it replaced.
      if (typeof data?.t === "number" && Number.isFinite(data.t)) ownEchoesFrom = Math.max(ownEchoesFrom, data.t);
      if (!gapDoneWait) break;
      const done = { ...gapDoneWait.data, x: data?.x, y: data?.y, direction: data?.direction, walk: data?.walk, catchUpMs: data?.catchUpMs };
      gapDoneWait.data = done;
      if (Number(data?.seq) >= gapSeq) settleHandoff(done);
      break;
    }
    case "LOAD_PLAYERS": {
      await handleLoadPlayersPacket(data);
      break;
    }
    case "DISCONNECT_MALIFORMED": {
      if (!data) return;
      const arrayToDisconnect = Array.isArray(data) ? data : [data];
      arrayToDisconnect.forEach((playerData) => {
        const player = Array.from(cache.players).find(
          (player) => player.id === playerData.id
        );
        if (player) {
          cache.players.delete(player);
        }
      });
      break;
    }
    case "DISCONNECT_PLAYER": {
      if (!data || !data.id || !data.username) return;

      const player = Array.from(cache.players).find(
        (player) => player.id === data.id
      );
      if (player && !(await heldLeave({ player }))) {
        cache.players.delete(player);
      }

      break;
    }
    case "DESPAWN_PLAYER": {
      if (!data || !data.id) return;

      const player = Array.from(cache.players).find(
        (player) => player.id === data.id
      );
      if (player && !(await heldLeave({ player }))) {
        cache.players.delete(player);
      }

      break;
    }
    case "BATCH_DISCONNECT_PLAYER": {

      if (!Array.isArray(data)) return;

      for (const despawnData of data as { id: string; reason: string }[]) {
        if (!despawnData?.id) continue;

        const player = Array.from(cache.players).find(
          (p) => p.id === despawnData.id
        );
        if (player && !(await heldLeave({ player }))) {
          cache.players.delete(player);
        }
      }
      break;
    }
    case "CREATURE_SPAWN": {
      applyCreatureSpawn(data);
      break;
    }
    case "GATHER_NODE_SPAWN": {
      applyGatherSpawn(data);
      break;
    }
    case "LINE": {
      // A line cast, a bite, a catch or a line taken in, of anyone on the map (fishing.ts)
      applyFishing(data);
      break;
    }
    case "ACTIVITY_TILES": {
      // Which tiles are marked for which activities, sent at login and after every save that changes them
      setActivityTiles(data);
      (window as any).tileEditor?.activitiesChanged();
      break;
    }
    case "TIMING_BAR": {
      // The own timing bar: a new round, or its end
      applyTimingBar(data);
      break;
    }
    case "TILE_CHOICES": {
      // A tile or a dead creature used that more than one activity the player could do is for: they pick
      chooseActivity(data);
      break;
    }
    case "TILE_ACTIVITY_DATA": {
      // The map editor's Activities tab: every marked tile, and the activities and rule sets to pick from
      (window as any).tileEditor?.activityData(data);
      // the profession editor, once loaded, says which tiles go by a rule set (professioneditor.ts)
      (window as any).professionEditorAsk?.();
      break;
    }
    case "GATHER_NODE_DESPAWN": {
      applyGatherDespawn(data);
      break;
    }
    case "CREATURE_MOVE": {
      applyCreatureMove(data);
      break;
    }
    case "CREATURE_STATE": {
      applyCreatureState(data);
      break;
    }
    case "CREATURE_HEALTH": {
      applyCreatureHealth(data);
      break;
    }
    case "PLAYER_COMBAT": {
      // Another player went into or out of combat: their bars show over the head while they fight.
      const fighter = Array.from(cache.players).find((p) => String(p.id) === String(data?.id)) ?? cache.pendingPlayers?.get(data?.id);
      if (fighter) fighter.combat = !!data.combat;
      break;
    }
    case "PLAYER_SIZE": {
      // An admin's /zoom: how large they are drawn (playersize.ts).
      const resized = Array.from(cache.players).find((p) => String(p.id) === String(data?.id)) ?? cache.pendingPlayers?.get(data?.id);
      if (resized) resized.bodySize = Number(data.size);
      break;
    }
    case "CREATURE_COMBAT_TEXT": {
      applyCreatureCombatText(data);
      break;
    }
    case "TOGGLE_ITEM_EDITOR": {
      import("./itemeditor.js").then((m) => m.default.toggle());
      break;
    }
    case "ITEM_EDITOR_DATA": {
      import("./itemeditor.js").then((m) => m.default.onData(data));
      import("./itempreview.js").then((m) => m.default.onData(data));
      break;
    }
    case "ITEM_EDITOR_RESULTS": {
      import("./itemeditor.js").then((m) => m.default.onResults(data));
      import("./itempreview.js").then((m) => m.default.onResults(data));
      break;
    }
    case "ITEM_EDITOR_RESULT": {
      import("./itemeditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "ITEM_EDITOR_UPDATED": {
      import("./itemeditor.js").then((m) => m.default.onUpdated(data));
      import("./itempreview.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "TOGGLE_MOUNT_EDITOR": {
      import("./mounteditor.js").then((m) => m.default.toggle());
      break;
    }
    case "MOUNT_EDITOR_DATA": {
      import("./mounteditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "MOUNT_EDITOR_RESULT": {
      import("./mounteditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "MOUNT_EDITOR_UPDATED": {
      import("./mounteditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "TOGGLE_GAME_SETTINGS_EDITOR": {
      import("./gamesettings.js").then((m) => m.default.toggle());
      break;
    }
    case "GAME_SETTINGS_EDITOR_DATA": {
      import("./gamesettings.js").then((m) => m.default.onData(data));
      break;
    }
    case "GAME_SETTINGS_EDITOR_RESULT": {
      import("./gamesettings.js").then((m) => m.default.onResult(data));
      break;
    }
    case "GAME_SETTINGS_EDITOR_UPDATED": {
      import("./gamesettings.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "TOGGLE_CUTSCENE_EDITOR": {
      import("./cutsceneeditor.js").then((m) => m.default.toggle());
      break;
    }
    case "CUTSCENE_EDITOR_DATA": {
      import("./cutsceneeditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "CUTSCENE_EDITOR_RESULT": {
      import("./cutsceneeditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "CUTSCENE_EDITOR_RESOLVED": {
      import("./cutsceneeditor.js").then((m) => m.default.onResolved(data));
      break;
    }
    case "CUTSCENE_EDITOR_UPDATED": {
      import("./cutsceneeditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "CUTSCENE_PLAY": {
      startCutscene(data);
      break;
    }
    case "CUTSCENE_STOP": {
      stopCutscene(data);
      break;
    }
    case "TOGGLE_SPELL_EDITOR": {
      import("./spelleditor.js").then((m) => m.default.toggle());
      break;
    }
    case "SPELL_EDITOR_DATA": {
      import("./spelleditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "SPELL_EDITOR_RESULTS": {
      import("./spelleditor.js").then((m) => m.default.onResults(data));
      break;
    }
    case "SPELL_EDITOR_RESULT": {
      import("./spelleditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "SPELL_EDITOR_UPDATED": {
      import("./spelleditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "TOGGLE_WEATHER_EDITOR": {
      import("./weathereditor.js").then((m) => m.default.toggle());
      break;
    }
    case "WEATHER_EDITOR_DATA": {
      import("./weathereditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "WEATHER_EDITOR_RESULT": {
      import("./weathereditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "WEATHER_EDITOR_UPDATED": {
      import("./weathereditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "TOGGLE_MAILBOX_EDITOR": {
      import("./mailboxeditor.js").then((m) => m.default.toggle());
      break;
    }
    case "MAILBOX_EDITOR_DATA": {
      import("./mailboxeditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "MAILBOX_EDITOR_RESULT": {
      import("./mailboxeditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "MAILBOX_EDITOR_UPDATED": {
      import("./mailboxeditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "TOGGLE_WORLD_MAP_EDITOR": {
      import("./worldmapeditor.js").then((m) => m.default.toggle());
      break;
    }
    case "WORLD_MAP_EDITOR_DATA": {
      import("./worldmapeditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "WORLD_MAP_EDITOR_RESULT": {
      import("./worldmapeditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "WORLD_MAP_EDITOR_UPDATED": {
      import("./worldmapeditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "TOGGLE_PROFESSION_EDITOR": {
      import("./professioneditor.js").then((m) => m.default.toggle());
      break;
    }
    case "PROFESSION_EDITOR_DATA": {
      import("./professioneditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "PROFESSION_EDITOR_RESULT": {
      import("./professioneditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "PROFESSION_EDITOR_PREVIEW_SPOTS": {
      import("./professioneditor.js").then((m) => m.default.onAreaPreview(data));
      break;
    }
    case "PROFESSION_EDITOR_UPDATED": {
      import("./professioneditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "ACHIEVEMENTS": {
      import("./achievements.js").then((m) => m.onAchievements(data));
      break;
    }
    case "ACHIEVEMENT_EARNED": {
      import("./achievements.js").then((m) => m.onEarned(data));
      break;
    }
    case "TOGGLE_ACHIEVEMENT_EDITOR": {
      import("./achievementeditor.js").then((m) => m.default.toggle());
      break;
    }
    case "ACHIEVEMENT_EDITOR_DATA": {
      import("./achievementeditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "ACHIEVEMENT_EDITOR_RESULT": {
      import("./achievementeditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "ACHIEVEMENT_EDITOR_UPDATED": {
      import("./achievementeditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "TOGGLE_CLASS_EDITOR": {
      import("./classeditor.js").then((m) => m.default.toggle());
      break;
    }
    case "CLASS_EDITOR_DATA": {
      import("./classeditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "CLASS_EDITOR_RESULT": {
      import("./classeditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "CLASS_EDITOR_UPDATED": {
      import("./classeditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    // The Instance Editor: one window with the tabs Dungeons, Portals and Summoning stones (/de, /poe open it alike).
    case "TOGGLE_DUNGEON_EDITOR": {
      import("./dungeontool.js").then((m) => m.default.toggle());
      break;
    }
    case "DUNGEON_EDITOR_DATA": {
      import("./dungeontool.js").then((m) => m.default.onData("dungeons", data));
      break;
    }
    case "DUNGEON_EDITOR_RESULT": {
      import("./dungeontool.js").then((m) => m.default.onResult("dungeons", data));
      break;
    }
    case "DUNGEON_EDITOR_UPDATED": {
      import("./dungeontool.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "BATTLEGROUND_EDITOR_DATA": {
      import("./dungeontool.js").then((m) => m.default.onData("battlegrounds", data));
      break;
    }
    case "BATTLEGROUND_EDITOR_RESULT": {
      import("./dungeontool.js").then((m) => m.default.onResult("battlegrounds", data));
      break;
    }
    case "LIVE_BATTLE_DATA": {
      import("./dungeontool.js").then((m) => m.default.onData("live", data));
      break;
    }
    case "LIVE_BATTLE_RESULT": {
      import("./dungeontool.js").then((m) => m.default.onResult("live", data));
      break;
    }
    case "LIVE_BATTLE_VIEW": {
      import("./dungeontool.js").then((m) => m.default.onBattle(data));
      break;
    }
    case "PORTAL_EDITOR_DATA": {
      import("./dungeontool.js").then((m) => m.default.onData("portals", data));
      break;
    }
    case "PORTAL_EDITOR_RESULT": {
      import("./dungeontool.js").then((m) => m.default.onResult("portals", data));
      break;
    }
    case "SUMMON_STONE_EDITOR_DATA": {
      import("./dungeontool.js").then((m) => m.default.onData("stones", data));
      break;
    }
    case "SUMMON_STONE_EDITOR_RESULT": {
      import("./dungeontool.js").then((m) => m.default.onResult("stones", data));
      break;
    }
    case "PLAYER_EDITOR_OPEN": {
      if (typeof data?.target === "string") import("./playereditor.js").then((m) => m.default.open(data.target));
      break;
    }
    case "PLAYER_EDITOR_DATA": {
      import("./playereditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "PLAYER_EDITOR_RESULTS": {
      import("./playereditor.js").then((m) => m.default.onResults(data));
      break;
    }
    case "PLAYER_EDITOR_RESULT": {
      import("./playereditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "STAFF_TOOLS": {
      // The tools this player may open, sent at login: the staff bar on the right of the screen.
      import("./stafftoolbar.js").then((m) => m.showStaffTools(data?.tools));
      break;
    }
    case "TOGGLE_CONTROL_PANEL": {
      import("./controlpanel.js").then((m) => m.default.toggle());
      break;
    }
    case "CONTROL_PANEL_DATA": {
      import("./controlpanel.js").then((m) => m.default.onData(data));
      break;
    }
    case "CONTROL_PANEL_RESULTS": {
      import("./controlpanel.js").then((m) => m.default.onResults(data));
      break;
    }
    case "CONTROL_PANEL_RESULT": {
      import("./controlpanel.js").then((m) => m.default.onResult(data));
      break;
    }
    case "TOGGLE_CREATURE_EDITOR": {
      import("./creatureeditor.js").then((m) => m.default.toggle());
      break;
    }
    case "CREATURE_EDITOR_DATA": {
      import("./creatureeditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "CREATURE_EDITOR_RESULT": {
      import("./creatureeditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "CREATURE_EDITOR_UPDATED": {
      import("./creatureeditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "CREATURE_DEBUG": {
      import("./creatureeditor.js").then((m) => m.default.onDebug(data));
      break;
    }
    case "CREATURE_TARGETED": {
      if (typeof data?.id !== "number") break;
      cache.players.forEach((player) => {
        player.targeted = false;
      });
      setPartyTarget(null);
      cache.targetId = `c:${data.id}`;
      break;
    }
    case "CREATURE_CAST": {
      applyCreatureCast(data);
      break;
    }
    case "CREATURE_CAST_END": {
      applyCreatureCastEnd(data);
      break;
    }
    case "CREATURE_GROUND": {
      applyGround(data);
      break;
    }
    case "CREATURE_AURAS": {
      applyCreatureAuras(data);
      break;
    }
    case "CREATURE_TAP": {
      applyCreatureTap(data);
      break;
    }
    case "CREATURE_LOOTABLE": {
      applyCreatureLootable(data);
      if (data?.lootable === false && typeof data?.id === "number") {
        import("./creatureloot.js").then(({ closeCreatureLoot }) => closeCreatureLoot(data.id));
      }
      break;
    }
    case "CREATURE_USES": {
      applyCreatureUses(data);
      break;
    }
    case "CREATURE_XP": {
      applyCreatureXp(data, cachedPlayerId);
      break;
    }
    case "LOOT_RECEIVED": {
      showLoot(data);
      break;
    }
    case "CREATURE_LOOT_CONTENTS": {
      if (typeof data?.id !== "number") break;
      import("./creatureloot.js").then(({ showCreatureLoot }) => showCreatureLoot(data.id, data.items || [], data.copper || 0));
      break;
    }
    case "CREATURE_DESPAWN": {
      const removed = applyCreatureDespawn(data);
      const targetedCreature = parseCreatureTarget(cache.targetId);
      if (targetedCreature !== null && removed.includes(targetedCreature)) {
        cache.targetId = null;
      }
      // A corpse that is gone takes its loot window with it.
      if (removed.length) import("./creatureloot.js").then(({ closeCreatureLoot }) => removed.forEach(closeCreatureLoot));
      break;
    }
    case "MOVEXY": {
      if (data instanceof Uint8Array || data instanceof ArrayBuffer) {
        const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
        // [u8 header][u32 id][i32 x][i32 y][u8 dir|stealth][u8 walks on][u32 s][u16 ms]
        if (bytes.length < 15) break;

        const DIRECTION_MAP = [
          "up", "down", "left", "right",
          "upleft", "upright", "downleft", "downright"
        ];

        const view = new DataView(bytes.buffer, bytes.byteOffset, 15);
        const playerId = view.getUint32(1, true);
        const x = view.getInt32(5, true);
        const y = view.getInt32(9, true);
        const dirStealth = bytes[13];
        const direction = dirStealth & 0x0F;
        const stealth = (dirStealth >> 4) & 0x0F;
        // A jump the mover walks on from (an admin's teleport mid-walk): 1, else 0.
        const walksOn = bytes[14] === 1 ? 1 : 0;
        // Trailing server send time: [u32 seconds][u16 ms].
        const sentAt = bytes.length >= 21
          ? new DataView(bytes.buffer, bytes.byteOffset).getUint32(15, true) * 1000 + new DataView(bytes.buffer, bytes.byteOffset).getUint16(19, true)
          : undefined;

        data = {
          i: playerId,
          d: { x, y, dr: DIRECTION_MAP[direction] || "down" },
          r: 0,
          s: stealth,
          t: sentAt,
          w: walksOn
        };
        // The answer to a numbered walk input (the engine's socket/selfecho.ts):
        // [u16 input number][u32 ms walked since it was applied][u16 speed px/s x 10][u8 flags: 1 the walk stopped].
        if (bytes.length >= 30) {
          const tail = new DataView(bytes.buffer, bytes.byteOffset, 30);
          data.q = { seq: tail.getUint16(21, true), elapsed: tail.getUint32(23, true), speed: tail.getUint16(27, true) / 10, stopped: (bytes[29] & 1) === 1 };
        }
      }

      if (data._data === "abort") {
        break;
      }

      if (!sessionActive || !cachedPlayerId) {
        break;
      }

      const playerId = data.i || data.id;

      const player = Array.from(cache.players).find(
        (player) => player.id == playerId
      );

      const moveData = data.d || data._data;

      if (player) {
        // Handle player movement
        const sx = Math.round(moveData.x);
        const sy = Math.round(moveData.y);
        if (stepsTo(player, sx, sy)) player.typing = false;
        const sentAt = typeof data.t === "number" ? data.t : null;
        if (playerId == cachedPlayerId && handoffBegun) break;
        if (playerId == cachedPlayerId && (gapDoneWait || (sentAt !== null && sentAt < ownEchoesFrom))) break;
        // The local player's walk is played here (selfpredict.ts): the engine's point checks it, it is not drawn.
        if (playerId == cachedPlayerId && selfPrediction.active) {
          const warpedHere = !!player.serverPosition && Math.hypot(sx - player.serverPosition.x, sy - player.serverPosition.y) >= TELEPORT_PX;
          const now = performance.now();
          if (data.q) selfPrediction.answer({ seq: data.q.seq, elapsed: data.q.elapsed, x: sx, y: sy, speed: data.q.speed, stopped: data.q.stopped }, now, player);
          else if (takesUnnumbered(selfPrediction, warpedHere)) selfPrediction.place(sx, sy, now);
          handoffSettle.cancel();
          if (player.serverPosition) {
            player.serverPosition.x = sx;
            player.serverPosition.y = sy;
          }
          player.lastServerUpdate = now;
          if (warpedHere && !carries.has(playerId)) void import('./layeredAnimation.js').then(({ changeLayeredAnimation }) => faceArrival(player, moveData?.dr, changeLayeredAnimation, data.w === 1));
          noteFirstPosition();
          break;
        }
        const echoAt = playerId == cachedPlayerId
          ? keptWalkDating.date(player.moveSamples ??= [], sx, sy, sampleTime(sentAt), performance.now(), { renderAt: lastRenderTime(), headroom: renderHeadroom(), offset: getClockOffset() }, player.lastDirection, speedMultiplierOf(player))
          : sampleTime(sentAt);
        // (the point is the drawn spot while the draw is past a kept walk's first echoes: it waits there, never steps back)
        const drawnPoint = playerId == cachedPlayerId ? keptWalkDating.point(sx, sy) : { x: sx, y: sy, held: false, until: 0 };
        if (!pushEcho(player.moveSamples ??= [], drawnPoint.x, drawnPoint.y, echoAt)) break;
        if (drawnPoint.held) Object.assign(player.moveSamples[player.moveSamples.length - 1], { held: true, heldUntil: drawnPoint.until });
        // (A held echo leaves the settle armed: it is not the node's walk shown yet.)
        if (playerId == cachedPlayerId && !drawnPoint.held) handoffSettle.cancel();
        // A warp, not a step (a teleport portal on the same map): they face the way the server says (down) at once.
        const warped = !!player.serverPosition && Math.hypot(sx - player.serverPosition.x, sy - player.serverPosition.y) >= TELEPORT_PX;
        player.serverPosition.x = sx;
        player.serverPosition.y = sy;
        player.lastServerUpdate = performance.now();
        player.position.x = sx;
        player.position.y = sy;
        if (warped && !carries.has(playerId)) void import('./layeredAnimation.js').then(({ changeLayeredAnimation }) => faceArrival(player, moveData?.dr, changeLayeredAnimation, data.w === 1));

        if (playerId == cachedPlayerId) {
          noteFirstPosition();
        }
      } else if (!snapshotApplied) {
        pendingMovements.push({ id: playerId, _data: moveData, revision: data.r || 0 });
      }
      break;
    }
    case "BATCH_MOVEXY": {

      if (!sessionActive || !cachedPlayerId) {
        break;
      }

      let movements: any[] = [];
      /** Server send time of this batch, when it carries one. */
      let batchSentAt: number | null = null;

      if (data instanceof Uint8Array || data instanceof ArrayBuffer) {
        const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
        if (bytes.length === 0) break;

        const HEADER_BYTE = 0x01;
        if (bytes[0] === HEADER_BYTE) {
          const DIRECTION_MAP = [
            "up", "down", "left", "right",
            "upleft", "upright", "downleft", "downright"
          ];

          let offset = 1;
          const countView = new DataView(bytes.buffer, bytes.byteOffset + offset, 2);
          const count = countView.getUint16(0, true);
          offset += 2;

          for (let i = 0; i < count; i++) {
            if (offset + 4 > bytes.length) break;

            const idView = new DataView(bytes.buffer, bytes.byteOffset + offset, 4);
            const playerId = idView.getUint32(0, true);
            offset += 4;

            if (offset + 9 > bytes.length) break;
            const moveView = new DataView(bytes.buffer, bytes.byteOffset + offset, 9);
            const x = moveView.getInt32(0, true);
            const y = moveView.getInt32(4, true);
            const dirStealth = bytes[offset + 8];
            const direction = dirStealth & 0x0F;
            const stealth = (dirStealth >> 4) & 0x0F;
            offset += 9;

            movements.push({
              i: playerId,
              d: { x, y, dr: DIRECTION_MAP[direction] || "down" },
              r: 0,
              s: stealth
            });
          }
          // Trailing probe after the entries: [u32 seq][u32 seconds][u16 ms].
          if (offset + 10 <= bytes.length) {
            const probe = new DataView(bytes.buffer, bytes.byteOffset + offset, 10);
            batchSentAt = probe.getUint32(4, true) * 1000 + probe.getUint16(8, true);
          }
        } else {
          try {
            const decoder = new TextDecoder();
            const decoded = JSON.parse(decoder.decode(bytes));
            movements = decoded.data || decoded;
          } catch (e) {
            break;
          }
        }
      } else if (Array.isArray(data)) {
        movements = data;
      } else {
        break;
      }

      // One timeline point for the whole batch: every entry was sent together.
      const batchTime = movements.length > 0 ? sampleTime(batchSentAt) : 0;
      if (movements.length > 0) noteBatch(batchTime);

      for (const movement of movements) {

        const moveData = movement.d || movement._data;
        const playerId = movement.i || movement.id;

        if (moveData === "abort") continue;

        const player = Array.from(cache.players).find(
          (p) => p.id == playerId
        );

        if (!player) {

          if (!snapshotApplied) {
            pendingMovements.push({ id: playerId, _data: moveData, revision: movement.r || 0 });
          }
          continue;
        }

        if (playerId == cachedPlayerId) continue;

        const sx = Math.round(moveData.x);
        const sy = Math.round(moveData.y);
        // Out-of-order datagram older than a step already applied: drop it.
        if (!pushSample(player.moveSamples ??= [], sx, sy, batchTime)) continue;

        if (stepsTo(player, sx, sy)) player.typing = false;
        // A warp, not a step (as MOVEXY): they face the way the server says at once.
        const warped = !!player.serverPosition && Math.hypot(sx - player.serverPosition.x, sy - player.serverPosition.y) >= TELEPORT_PX;
        player.serverPosition.x = sx;
        player.serverPosition.y = sy;
        player.lastServerUpdate = performance.now();
        player.position.x = sx;
        player.position.y = sy;
        if (warped) void import('./layeredAnimation.js').then(({ changeLayeredAnimation }) => faceArrival(player, moveData?.dr, changeLayeredAnimation));
      }
      break;
    }
    case "CREATE_NPC": {
      await isLoaded();
      if (!data) return;
      addStreamedNpc(data);
      break;
    }
    // NPCs whose map chunks left the player's range (server systems/npcStreaming.ts)
    case "UNLOAD_NPCS": {
      const ids: any[] = Array.isArray(data?.ids) ? data.ids : [];
      if (ids.length && cache?.npcs && !(await heldLeave({ npcs: ids }))) {
        const drop = new Set(ids);
        cache.npcs = cache.npcs.filter((n: any) => !drop.has(n.id));
      }
      break;
    }
    case "LOAD_NPCS": {
      await isLoaded();
      const list = Array.isArray(data?.npcs) ? data.npcs : [];
      for (const npcData of list) addStreamedNpc(npcData);
      break;
    }
    // The zones of a map were saved in the map editor: the map the player is on takes them at once.
    case "MAP_ZONES": {
      // the profession editor says which zones go by a rule set, of every map
      (window as any).professionEditorAsk?.();
      const map = window.mapData as any;
      const bare = (name: unknown) => String(name ?? "").replace(/\.json$/i, "");
      if (!map || !data || bare(data.mapName) !== bare(map.name)) break;
      const list = Array.isArray(data.zones) ? data.zones : [];
      // the map editor, once opened, keeps the zones by name (tileeditor.ts): they stay that way
      if (map.zones && !Array.isArray(map.zones)) map.zones = Object.fromEntries(list.map((z: any) => [z.name, z]));
      else map.zones = list.length ? list : null;
      // the storms read their zones apart (as LOAD_MAP sends them): kind "desert" and kind "snow"
      const deserts = zonesOfKind(list, "desert"), snowfields = zonesOfKind(list, "snow");
      map.deserts = deserts.length ? deserts : null;
      map.snowfields = snowfields.length ? snowfields : null;
      zonesLoaded({ fresh: false });
      break;
    }
    case "LOAD_MAP":
      {
        // A map this page keeps comes as its spawn only: the kept part makes it whole (and one sent whole is kept).
        data = wholeLoadMap(data);
        // A reconnect (attemptReconnect) logs in again: its LOAD_MAP is quiet, and to the map already drawn it keeps the
        // map, its chunks, the camera and the weather the login sent just before it (only what is on the map is sent again).
        const quiet = reconnectingInPlace;
        reconnectingInPlace = false;
        const stay = quiet && loaded && !!window.mapData && shownMapKey === mapKeyOf(data);
        if (stay) {
          const kept = window.mapData as any;
          for (const key of ["warps", "graveyards", "chests", "dungeonPortals", "summoningStones"]) kept[key] = data?.[key] ?? null;
          kept.spawnX = data?.spawnX || 0;
          kept.spawnY = data?.spawnY || 0;
          // The node took the login, as below: the switches that led here were not a loop.
          lastHandoffDoneAt = null;
          lastHandoffDoneStamp = null;
          clearSwitches();
          endHandoffGap();
          cancelKeptWalk();
          cancelHandoffSweep();
          hideReviveOfferPopup();
          loaded = false;
          movementAllowed = false;
          selfPlayerSpriteLoaded = false;
          snapshotApplied = false;
          clearMapEntities();
          const { loadingScreen } = await import('./ui.js');
          if (loadingScreen) loadingScreen.style.display = 'none';
          (window as any).__suppressLoadingScreen = true;
          loaded = true;
          requestWakeLock();
          (window as any).__firstFrameRendered = false;
          hideLoadingScreen();
          break;
        }
        // A player by a portal walks on into it, and is not drawn until the next map is shown (portaltransit.ts). That
        // walk is seen to its end, into the portal's opening, before the last map goes.
        const { transit } = await import("./portaltransit.js");
        transit.mapLoading(performance.now());
        // what leaves the map being left is kept until that map goes, under the fade (leavehold.ts)
        if (loaded) leaveHold.mapChanging();
        const walkingIn = loaded ? transit.walkInLeft(performance.now()) : 0;
        // (looked up while they walk in, so the cover comes up as the walk ends)
        const readiness = loaded ? arrivalReadiness(data) : null;
        movementAllowed = false;
        if (walkingIn > 0) {
          await new Promise((resolve) => setTimeout(resolve, walkingIn));
        }
        // The screen is covered before anything of the next map is worked on: what follows holds the frame up.
        const ready = readiness ? await readiness : "far";
        // A reconnect to another map loads it in place: no loading screen and no fade (attemptReconnect).
        const useBlackFade = quiet || ready === "here" || (ready === "near" && data?.hasWeather !== true);
        if (loaded && !quiet) await coverForLoad(useBlackFade);
        // Nothing of the last map's portals is kept: their pictures, colours and feeds.
        (await import("./portalfx.js")).resetPortalFx();
        import("./dungeontool.js").then((m) => m.default.onMapChanged());
        // The node took the login (a SWITCH comes before this): the switches that led here were not a loop.
        lastHandoffDoneAt = null;
        lastHandoffDoneStamp = null;
        clearSwitches();
        endHandoffGap();
        cancelKeptWalk();
        printHandoffMarks();
        cancelHandoffSweep();
        // The new node could not resume the handoff (it sends LOAD_MAP instead of HANDOFF_DONE): a full login.
        if (handoffResume) {
          handoffResume = false;
          resetClockEpoch();
          resetWorldForLogin();
          repeatCutsceneState();
        }
        // a different map: the world map view (worldmap.ts) closes and loads the new map's image next time
        import("./worldmap.js").then((m) => m.closeWorldMap());
        const isTransition = loaded;
        if (isTransition) stopAfterMapLoad.mapLoaded();

        loaded = false;
        movementAllowed = false;
        selfPlayerSpriteLoaded = false;
        snapshotApplied = false;

        if (_hideScreenTimer) {
          clearTimeout(_hideScreenTimer);
          _hideScreenTimer = null;
        }

        const te = (window as any).tileEditor;
        const teWasActive = te?.isActive;

        if (isTransition) {
          // A reconnect's login sent the weather before this LOAD_MAP: it is applied with the self spawn, as a warp's is.
          (window as any).__pendingWeather = quiet ? lastWeather : null;
          appliedWeatherKey = null;

          const { weatherCanvas, weatherCtx, loadingScreen } = await import('./ui.js');
          if (quiet && loadingScreen) loadingScreen.style.display = 'none';

          if (weatherCanvas && weatherCtx) {
            weatherCtx.clearRect(0, 0, weatherCanvas.width, weatherCanvas.height);
          }
          setWeatherType(null);
          setWeatherData(null);
          setHasWeather(false);
          setStormAmbience(false);
          setDarknessAmbience(false);

          clearMapEntities();

          const { resetCameraInitialized } = await import('./renderer.js');
          resetCameraInitialized();
          (window as any).__resetEditorCamera = !!teWasActive;

          (window as any).__suppressLoadingScreen = useBlackFade;
          (window as any).__firstFrameRendered = false;

          if (teWasActive) await te!.toggle();
        }
        applyLeaves(leaveHold.release());

        import("./skeletons.js").then((m) => m.clearSkeletons());
        hideReviveOfferPopup();
        loaded = await loadMap(data);
        shownMapKey = loaded ? mapKeyOf(data) : null;
        // NPCs sent ahead for this map while nearing its warp (held by addStreamedNpc)
        if (loaded) applyPreloadedNpcs();
        // The player faces the way the server puts them (down, out of a portal) from the first frame there, not the
        // way they walked in: before the self spawn, and any pose, from the new map. (After the walk in is drawn.)
        if (loaded) {
          const arriving = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
          if (arriving) {
            const { setLoadingHint } = await import('./ui.js');
            setLoadingHint("Characters");
            const { changeLayeredAnimation } = await import('./layeredAnimation.js');
            await faceArrival(arriving, data?.direction, changeLayeredAnimation);
          }
        }

        if (loaded) {
          requestWakeLock();
          const { progressBar } = await import('./ui.js');
          if (progressBar) progressBar.style.width = '100%';
          await new Promise(resolve => setTimeout(resolve, 200));
          (window as any).__firstFrameRendered = false;
          (window as any).__minimapRendered = false;
          hideLoadingScreen();
        }

        if (loaded) {
          if (teWasActive) {
            void Promise.resolve(te.toggle()).catch((error: unknown) => console.error("The tile editor could not be opened again after the warp:", error));
          }

          const ne = (window as any).npcEditor;
          if (ne?.isActive) ne.refresh();
        }
      }
      break;
    case "DUNGEON_PORTAL_PREVIEW_DATA": {
      const { setPortalPreview } = await import("./portalfx.js");
      void setPortalPreview(data);
      break;
    }
    // A dungeon or a dungeon portal was saved or deleted: its portals are drawn again from previews asked for anew.
    case "DUNGEON_PORTALS_CHANGED": {
      const { forgetPortalPreviews } = await import("./portalfx.js");
      forgetPortalPreviews();
      // the Instance Editor's Dungeons tab lists the dungeon portals to pick from
      import("./dungeontool.js").then((m) => m.default.onPortalsChanged());
      break;
    }
    // A frame of the portal peek feed: the live players on the far side of a portal the player stands near.
    case "DUNGEON_PORTAL_PEEK_DATA": {
      const { setPortalPeek } = await import("./portalfx.js");
      setPortalPeek(data);
      break;
    }
    // The portals of a map were saved in the Instance Editor (on its Portals tab, or linked on its Dungeons tab): the map the
    // player is on takes them at once, and an open Instance Editor lists them again.
    case "MAP_PORTALS": {
      const map = window.mapData as any;
      const bare = (name: unknown) => String(name ?? "").replace(/\.json$/i, "");
      if (!map || !data || bare(data.mapName) !== bare(map.name)) break;
      const list = Array.isArray(data.portals) ? data.portals : [];
      // the map editor, once opened, keeps the portals by name (tileeditor.ts): they stay that way
      if (map.dungeonPortals && !Array.isArray(map.dungeonPortals)) map.dungeonPortals = Object.fromEntries(list.map((p: any) => [p.name, p]));
      else map.dungeonPortals = list.length ? list : null;
      const { forgetPortalPreviews } = await import("./portalfx.js");
      forgetPortalPreviews();
      import("./dungeontool.js").then((m) => m.default.onMapChanged());
      break;
    }
    case "MAP_SUMMONING_STONES": {
      const map = window.mapData as any;
      const bare = (name: unknown) => String(name ?? "").replace(/\.json$/i, "");
      if (!map || !data || bare(data.mapName) !== bare(map.name)) break;
      const list = Array.isArray(data.stones) ? data.stones : [];
      // kept by name when the map has them that way, as the portals are
      if (map.summoningStones && !Array.isArray(map.summoningStones)) map.summoningStones = Object.fromEntries(list.map((s: any) => [s.name, s]));
      else map.summoningStones = list.length ? list : null;
      import("./dungeontool.js").then((m) => m.default.onMapChanged());
      break;
    }
    case "PRELOAD_MAP_CHUNKS":
      {
        const { preloadChunks } = await import('./map.js');
        preloadChunks(data).catch((err: any) =>
          console.warn(`Failed to preload map chunks: ${err}`)
        );
      }
      break;
    case "LOGIN_SUCCESS":
      {
        const connectionId = data;
        const chatDecryptionKey = envelope?.["chatDecryptionKey"];
        // The server's movement tick rate, which movement smoothing is timed by (30 Hz if it does not say).
        setServerTickRate(envelope?.["tickRate"]);
        // The live game settings (walk, mount and ghost speed); the defaults stay if the server does not say.
        setClientSpeeds(envelope?.["settings"] ?? {});
        setNpcHours(envelope?.["settings"]?.npcHours);
        setGameLooks(envelope?.["settings"]?.looks);
        setLootList(envelope?.["settings"]);
        setEffectParticlesMax(envelope?.["settings"]?.effectParticlesMax);
        setCrowdParticlesMax(envelope?.["settings"]?.crowdParticlesMax);
        setShadowStrength(envelope?.["settings"]?.shadows);
        setZoomLimits(envelope?.["settings"]?.zoom);
        setSpeechSize(envelope?.["settings"]?.speechSize);
        setPlateSize(envelope?.["settings"]?.nameplate);
        setFaintPlates(envelope?.["settings"]?.nameplate?.others);
        setNpcReach(envelope?.["settings"]?.npcReach);
        setDragLooks(envelope?.["settings"]?.drag);
        sessionStorage.setItem("connectionId", connectionId);
        const cachedPlayerIdBefore = cachedPlayerId;
        cachedPlayerId = connectionId;
        (window as any).cachedPlayerId = connectionId;
        sessionActive = true;

        // A resumed handoff keeps the world: the new node gave this connection the same id.
        if (handoffResume && connectionId === cachedPlayerIdBefore) {
          holdWorldForHandoffSweep();
        } else {
          resetWorldForLogin();
          // Not the resume the node announced (another id): this is a full login.
          // (and the duel kept for a resume is not this player's any more: the node ends it for who they were)
          if (handoffResume) clearDuel();
          if (handoffResume) resetClockEpoch();
          handoffResume = false;
        }

        // AUTH was sent with the LOGIN (sendLogin).
        sessionStorage.setItem("chatDecryptionKey", chatDecryptionKey);
      }
      break;
    // Log Out and Switch Character away from an inn count down (engine socket/logoutflow.ts).
    case "LOGOUT_COUNTDOWN": {
      stopMovementForLogout();
      startLogoutCountdown(data?.mode === "character" ? "character" : "logout", Number(data?.seconds) || 0, cancelLogout);
      break;
    }
    case "LOGOUT_CANCELLED": {
      endLogoutCountdown();
      break;
    }
    // The logout happens: the node closes the connection next, which is not a lost connection.
    case "LOGOUT_DONE": {
      loggedOut(data?.mode === "character" ? "character" : "logout");
      break;
    }
    case "LOGIN_FAILED":
      {
        window.location.href = "/";
      }
      break;
    case "CHARACTER_REQUIRED":
      closeHandled = true;
      window.location.href = "/character";
      break;
    case "SPELLS": {
      const slots = envelope?.["slots"];

      const grid = spellBookUI.querySelector("#grid");
      if (!grid) return;

      grid.querySelectorAll(".slot").forEach((slot) => {
        grid.removeChild(slot);
      });

      const spellsArray = Array.isArray(data) ? data : Object.values(data);

      // A spell that was in the book and is not in this one was unlearned: it leaves the hotbar too.
      const inBook = new Set(Array.isArray(data) ? data.map((spell: any) => spell.name) : Object.keys(data));
      let hotbarChanged = false;
      for (const name of Object.keys(cache.spells)) {
        if (inBook.has(name)) continue;
        delete cache.spells[name];
        hotbarSlots.forEach((hotbarSlot) => {
          if (hotbarSlot.dataset.spellName !== name) return;
          const existingKey = hotbarSlot.querySelector(".hotbar-key");
          hotbarSlot.innerHTML = "";
          if (existingKey) hotbarSlot.appendChild(existingKey);
          hotbarSlot.classList.add("empty");
          delete hotbarSlot.dataset.spellName;
          hotbarChanged = true;
        });
      }
      if (hotbarChanged) hotbarSaves.spellsLeft();

      if (spellsArray.length > 0) {

        for (let i = 0; i < spellsArray.length; i++) {
          const spell = spellsArray[i];

          const slot = document.createElement("div");
          slot.classList.add("slot");
          slot.classList.add("ui");
          slot.classList.add("common");

          slot.draggable = true;
          const spellName = spell.name || Object.keys(data)[i] || 'Unknown';
          slot.dataset.spellName = spellName;

          cache.spells[spellName] = {
            name: spellName,
            description: spell.description,
            mana: spell.mana,
            cooldown: spell.cooldown,
            cast_time: spell.cast_time,
            damage: spell.damage,
            type: spell.type,
            effects: spell.effects,
            spriteUrl: spell.spriteUrl,
            aoe_radius: spell.aoe_radius,
            ground_aoe: spell.ground_aoe,
            ground_duration: spell.ground_duration,
            can_move: spell.can_move,
            walk_during: spell.walk_during,
          };

          createSpellIconImage(spell.spriteUrl, (iconImage) => {
            slot.appendChild(iconImage);
          });

          slot.addEventListener("dragstart", (event: DragEvent) => {
            if (event.dataTransfer) {
              event.dataTransfer.effectAllowed = "copy";
              event.dataTransfer.setData("text/plain", slot.dataset.spellName || '');

              const iconImg = slot.querySelector('img');
              if (iconImg) {
                event.dataTransfer.setData("image/src", iconImg.src);
              }
            }
          });

          slot.addEventListener("click", () => {
            const spellName = slot.dataset.spellName;
            const spellData = cache.spells[spellName || ''];
            if (!spellName) return;
            const cd = spellCooldowns.get(spellName);
            if (cd && performance.now() < cd.end) return;
            if (spellData && spellData.ground_aoe) {
              cache.groundTargetingSpell = spellName;
              document.body.style.cursor = 'crosshair';
              return;
            }
            const target = Array.from(cache?.players).find(p => p?.targeted) || null;
            const creatureTarget = target ? null : parseCreatureTarget(cache.targetId);
            sendRequest({
              type: "HOTBAR",
              data: creatureTarget !== null
                ? { spell: slot.dataset.spellName, target: { id: creatureTarget }, creature: true }
                : { spell: slot.dataset.spellName, target }
            });
          });

          // Disable tooltips on mobile devices
          if (!window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
            setupSpellTooltip(slot, () => ({
              name: slot.dataset.spellName,
              description: spell.description,
              mana: spell.mana,
              cooldown: spell.cooldown,
              cast_time: spell.cast_time,
              damage: spell.damage,
              type: spell.type,
              effects: spell.effects,
              aoe_radius: spell.aoe_radius,
              ground_aoe: spell.ground_aoe,
              ground_duration: spell.ground_duration,
            }));
          }

          grid.appendChild(slot);
        }
      }

      const totalSlots = slots || 20;
      for (let i = spellsArray.length; i < totalSlots; i++) {
        const slot = document.createElement("div");
        slot.classList.add("slot");
        slot.classList.add("empty");
        slot.classList.add("ui");
        grid.appendChild(slot);
      }

      hotbarSlots.forEach((hotbarSlot) => {
        const spellName = hotbarSlot.dataset.spellName;
        if (spellName) {

          const matchingSpell = spellsArray.find((spell: any) =>
            (spell.name || '') === spellName
          );

          if (matchingSpell) {
            createSpellIconImage(matchingSpell.spriteUrl, (iconImage) => {
              // (the slot may hold something else by the time the icon is here)
              if (hotbarSlot.dataset.spellName !== spellName) return;
              const existingKey = hotbarSlot.querySelector(".hotbar-key");
              hotbarSlot.innerHTML = "";
              if (existingKey) hotbarSlot.appendChild(existingKey);
              hotbarSlot.classList.remove("empty");
              hotbarSlot.appendChild(iconImage);
            });
          }
        }
      });

      if (pendingSpellCooldowns) {
        for (const [spellName, remainingMs] of Object.entries(pendingSpellCooldowns)) {
          startPersistentSpellCooldown(spellName, Number(remainingMs));
        }
        pendingSpellCooldowns = null;
      }

      if (pendingSpellLockout > 0) {
        startSpellLockout(pendingSpellLockout / 1000);
        pendingSpellLockout = 0;
      }

      break;
    }
    case "HOTBAR": {
      replaceHotbar(data?.hotbar ?? null);
      break;
    }
    case "TALENTS": {
      onTalents(data ?? null);
      break;
    }
    case "SUBCLASS": {
      onSubclass(data ?? null);
      break;
    }
    case "RESOURCE": {
      showResource(data ?? null);
      break;
    }
    case "PARTY_ROLES": {
      setPartyRoles(data);
      showSheetClass();
      break;
    }
    case "LEARN_SPELL": {
      const spell = data;
      const grid = spellBookUI.querySelector("#grid");
      if (!grid || !spell?.name) break;

      cache.spells[spell.name] = {
        name: spell.name,
        description: spell.description,
        mana: spell.mana,
        cooldown: spell.cooldown,
        cast_time: spell.cast_time,
        damage: spell.damage,
        type: spell.type,
        effects: spell.effects,
        spriteUrl: spell.spriteUrl,
            aoe_radius: spell.aoe_radius,
            range: spell.range,
            ground_aoe: spell.ground_aoe,
            ground_duration: spell.ground_duration,
            is_thrown: spell.is_thrown,
            charge_distance: spell.charge_distance,
            teleport_behind: spell.teleport_behind,
            can_move: spell.can_move,
            walk_during: spell.walk_during,
          };

      const slot = document.createElement("div");
      slot.classList.add("slot", "ui", "common");
      slot.draggable = true;
      slot.dataset.spellName = spell.name;

      createSpellIconImage(spell.spriteUrl, (img) => slot.appendChild(img));

      slot.addEventListener("dragstart", (event: DragEvent) => {
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = "copy";
          event.dataTransfer.setData("text/plain", slot.dataset.spellName || "");
          const icon = slot.querySelector("img");
          if (icon) event.dataTransfer.setData("image/src", icon.src);
        }
      });
      slot.addEventListener("click", () => {
        const spellName = slot.dataset.spellName;
        const spellData = cache.spells[spellName || ''];
        if (!spellName) return;
        const cd = spellCooldowns.get(spellName);
        if (cd && performance.now() < cd.end) return;
        if (spellData && spellData.ground_aoe) {
          cache.groundTargetingSpell = spellName;
          document.body.style.cursor = 'crosshair';
          return;
        }
        const target = Array.from(cache?.players).find(p => p?.targeted) || null;
        const creatureTarget = target ? null : parseCreatureTarget(cache.targetId);
        sendRequest({
          type: "HOTBAR",
          data: creatureTarget !== null
            ? { spell: slot.dataset.spellName, target: { id: creatureTarget }, creature: true }
            : { spell: slot.dataset.spellName, target }
        });
      });
      // Disable tooltips on mobile devices
      if (!window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
        setupSpellTooltip(slot, () => cache.spells[spell.name] || { name: spell.name });
      }

      const empty = grid.querySelector(".slot.empty");
      if (empty) grid.replaceChild(slot, empty);
      else grid.appendChild(slot);

      hotbarSlots.forEach((s) => {
        if (s.dataset.spellName === spell.name) {
          createSpellIconImage(spell.spriteUrl, (img) => {
            if (s.dataset.spellName !== spell.name) return;
            const existingKey = s.querySelector(".hotbar-key");
            s.innerHTML = "";
            if (existingKey) s.appendChild(existingKey);
            s.classList.remove("empty");
            s.appendChild(img);
          });
        }
      });
      break;
    }
    case "UNLEARN_SPELL": {
      const name = data?.name;
      if (!name) break;

      delete cache.spells[name];

      const grid = spellBookUI.querySelector("#grid");
      if (grid) {
        const slot = grid.querySelector(`.slot[data-spell-name="${CSS.escape(name)}"]`);
        if (slot) {
          const empty = document.createElement("div");
          empty.classList.add("slot", "empty", "ui");
          grid.replaceChild(empty, slot);
        }
      }

      hotbarSlots.forEach((s) => {
        if (s.dataset.spellName === name) {
          s.innerHTML = "";
          s.classList.add("empty");
          delete s.dataset.spellName;
        }
      });
      break;
    }
    case "COLLECTABLES":
      {
        const slots = envelope?.["slots"];

        const grid = collectablesUI.querySelector("#grid");
        if (!grid) return;

        cache.collectables = data;

        grid.querySelectorAll(".slot").forEach((slot) => {
          grid.removeChild(slot);
        });

        if (data.length > 0) {

          for (let i = 0; i < data.length; i++) {

            const slot = document.createElement("div");
            slot.classList.add("slot");
            slot.classList.add("ui");
            slot.classList.add("epic");
            slot.dataset.collectableItem = data[i].item;

            if (data[i].iconUrl) {

              createCachedImage(data[i].iconUrl).then((iconImage) => {
                iconImage.width = 32;
                iconImage.height = 32;
                iconImage.draggable = false;
                slot.appendChild(iconImage);
              });

              slot.addEventListener("click", () => {

                if (data[i].type === "mount") {
                  import("./death.js").then((m) => {
                    if (m.isSelfActionLocked()) return;
                    cache.mount = data[i].item;
                    sendRequest({
                      type: "MOUNT",
                      data: { mount: data[i].item},
                    });
                  });
                }
              });
              grid.appendChild(slot);
            } else {
              slot.innerHTML = `${data[i].item}`;
              grid.appendChild(slot);
            }
          }
        }

        for (let i = 0; i < slots - data.length; i++) {
          const slot = document.createElement("div");
          slot.classList.add("slot");
          slot.classList.add("empty");
          slot.classList.add("ui");
          grid.appendChild(slot);
        }
        break;
      }
    case "ADD_INVENTORY_ITEM": {
      const item = data;
      if (!item?.name) break;

      const existingInCache = (cache.inventory || []).find((i: any) => i.name.toLowerCase() === item.name.toLowerCase());
      if (existingInCache) {
        existingInCache.quantity = item.quantity;
        itemsByName.set(item.name, existingInCache);
      } else {
        cache.inventory.push(item);
        itemsByName.set(item.name, item);
      }

      const existingSlot = inventoryGrid.querySelector(`[data-item-name="${item.name}"]`) as HTMLElement;
      if (existingSlot) {
        const ql = existingSlot.querySelector('.quantity-label');
        if (item.quantity > 1) {
          if (ql) {
            ql.textContent = `x${item.quantity}`;
          } else {
            const qty = document.createElement('div');
            qty.classList.add('quantity-label');
            qty.innerText = `x${item.quantity}`;
            qty.style.pointerEvents = 'none';
            existingSlot.appendChild(qty);
          }
        } else if (ql) {
          ql.remove();
        }
        break;
      }

      const grid = inventoryGrid;
      if (!grid) break;

      const slot = document.createElement("div");
      slot.classList.add("slot", "ui");
      slot.dataset.inventoryIndex = String(grid.querySelectorAll(".slot:not(.empty)").length);
      slot.draggable = true;
      slot.setAttribute("draggable", "true");
      slot.dataset.itemName = item.name;
      slot.dataset.itemType = item.type || "";
      if (item.quality) slot.classList.add(item.quality.toLowerCase() || "common");
      if (item.type === "equipment" && item.equipment_slot) {
        slot.dataset.equipmentSlot = item.equipment_slot;
      }

      setupItemTooltip(slot, () => {
        const name = slot.dataset.itemName;
        if (!name || !cache.inventory) return null;
        return cache.inventory.find((invItem: any) => invItem.name === name);
      });

      if (item.iconUrl) {
        createCachedImage(item.iconUrl).then((img) => {
          img.draggable = false;
          img.style.pointerEvents = "none";
          img.width = 32;
          img.height = 32;
          slot.appendChild(img);
          if (item.quantity > 1) {
            const qty = document.createElement("div");
            qty.classList.add("quantity-label");
            qty.innerText = `x${item.quantity}`;
            qty.style.pointerEvents = "none";
            slot.appendChild(qty);
          }
        });
      } else {
        slot.innerHTML = `${item.name}${item.quantity > 1 ? `<br>x${item.quantity}` : ""}`;
      }

      const empty = grid.querySelector(".slot.empty");
      if (empty) grid.replaceChild(slot, empty);
      else grid.appendChild(slot);

      setupInventorySlotHandlers();
      break;
    }
    case "REMOVE_INVENTORY_ITEM": {
      const name = data?.name;
      if (!name) break;

      const idx = cache.inventory.findIndex((i: any) => i.name === name);
      if (idx !== -1) cache.inventory.splice(idx, 1);
      itemsByName.delete(name);

      const grid = inventoryGrid;
      if (grid) {
        const slot = grid.querySelector(`.slot[data-item-name="${CSS.escape(name)}"]`);
        if (slot) {
          removeItemTooltip(slot as HTMLElement);
          const empty = document.createElement("div");
          empty.classList.add("slot", "empty", "ui");
          grid.replaceChild(empty, slot);
        }
      }

      setupInventorySlotHandlers();
      break;
    }
    case "ADD_COLLECTABLE": {
      if (!data?.item) break;

      cache.collectables.push(data);

      const grid = collectablesUI.querySelector("#grid");
      if (!grid) break;

      const slot = document.createElement("div");
      slot.classList.add("slot", "ui", "epic");
      slot.dataset.collectableItem = data.item;

      slot.addEventListener("click", () => {
        if (data.type === "mount") {
          import("./death.js").then((m) => {
            if (m.isSelfActionLocked()) return;
            cache.mount = data.item;
            sendRequest({ type: "MOUNT", data: { mount: data.item } });
          });
        }
      });

      if (data.iconUrl) {
        createCachedImage(data.iconUrl).then((img) => {
          img.width = 32;
          img.height = 32;
          img.draggable = false;
          slot.appendChild(img);
        });
        grid.appendChild(slot);
      } else {
        slot.innerHTML = `${data.item}`;
        grid.appendChild(slot);
      }

      const empty = grid.querySelector(".slot.empty");
      if (empty) grid.replaceChild(slot, empty);
      else grid.appendChild(slot);
      break;
    }
    case "REMOVE_COLLECTABLE": {
      const item = data?.item;
      if (!item) break;

      const idx = cache.collectables.findIndex((c: any) => c.item === item);
      if (idx !== -1) cache.collectables.splice(idx, 1);
      if (cache.mount === item) cache.mount = null;

      const grid = collectablesUI.querySelector("#grid");
      if (grid) {
        const slot = grid.querySelector(`.slot[data-collectable-item="${CSS.escape(item)}"]`);
        if (slot) {
          const empty = document.createElement("div");
          empty.classList.add("slot", "empty", "ui");
          grid.replaceChild(empty, slot);
        }
      }
      break;
    }
    case "EQUIPMENT": {


      cache.equipment = data;

      const statSheetOpen = statUI.style.display === "block";
      const showingCurrentPlayer = statUI.getAttribute("data-id") === String(cachedPlayerId);

      if (statSheetOpen && !showingCurrentPlayer) {
        break;
      }

      const leftSlots = ['helmet', 'necklace', 'shoulderguards', 'chestplate', 'wristguards', 'gloves', 'belt', 'pants'];
      const rightSlots = ['boots', 'ring_1', 'ring_2', 'trinket_1', 'trinket_2'];
      const bottomSlots = ['weapon', 'off_hand_weapon'];

      equipmentLeftColumn.innerHTML = '';
      leftSlots.forEach(slotType => {
        const slot = document.createElement('div');
        slot.className = 'slot empty ui';
        slot.setAttribute('data-slot', slotType);
        equipmentLeftColumn.appendChild(slot);
      });

      equipmentRightColumn.innerHTML = '';
      rightSlots.forEach(slotType => {
        const slot = document.createElement('div');
        slot.className = 'slot empty ui';
        slot.setAttribute('data-slot', slotType);
        equipmentRightColumn.appendChild(slot);
      });

      equipmentBottomCenter.innerHTML = '';
      bottomSlots.forEach(slotType => {
        const slot = document.createElement('div');
        slot.className = 'slot empty ui';
        slot.setAttribute('data-slot', slotType);
        equipmentBottomCenter.appendChild(slot);
      });

      setupEquipmentSlotHandlers();

      for (const [slotName, itemName] of Object.entries(data)) {
        if (!itemName) continue;

        if (slotName === 'body' || slotName === 'head') continue;

        const slotElement = document.querySelector(`.slot[data-slot="${slotName}"]`) as HTMLDivElement;
        if (!slotElement) {
          continue;
        }
        slotElement.dataset.itemName = String(itemName);

        // Look up item details from global cache or inventory cache
        let itemDetails = itemsByName.get(String(itemName)) || (cache.inventory || []).find((item: any) => item.name === itemName);

        // If item doesn't have iconUrl but has icon, generate it
        if (itemDetails && !itemDetails.iconUrl && itemDetails.icon) {
          itemDetails = {
            ...itemDetails,
            iconUrl: `${config.ASSET_SERVER_URL}/icon?name=${encodeURIComponent(itemDetails.icon)}`
          };
        }

        if (itemDetails && itemDetails.iconUrl) {

          if (itemDetails.quality) {
            slotElement.classList.add(itemDetails.quality.toLowerCase());
            slotElement.classList.remove("empty");
          }

          const iconSrc = itemDetails.iconUrl;

          slotElement.ondblclick = () => {

            hideItemTooltip();

            const inventorySlots = inventoryGrid.querySelectorAll(".slot");
            let firstEmptySlot = -1;
            inventorySlots.forEach((invSlot, idx) => {
              if (firstEmptySlot === -1 && invSlot.classList.contains("empty")) {
                firstEmptySlot = idx;
              }
            });

            sendRequest({
              type: "UNEQUIP_ITEM",
              data: { slot: slotName, targetSlotIndex: firstEmptySlot >= 0 ? firstEmptySlot : undefined },
            });
          };

          let lastTapTime = 0;
          slotElement.addEventListener("touchend", (e) => {
            const now = Date.now();
            if (now - lastTapTime < 300) {
              e.preventDefault();

              hideItemTooltip();

              const inventorySlots = inventoryGrid.querySelectorAll(".slot");
              let firstEmptySlot = -1;
              inventorySlots.forEach((invSlot, idx) => {
                if (firstEmptySlot === -1 && invSlot.classList.contains("empty")) {
                  firstEmptySlot = idx;
                }
              });

              sendRequest({
                type: "UNEQUIP_ITEM",
                data: { slot: slotName, targetSlotIndex: firstEmptySlot >= 0 ? firstEmptySlot : undefined },
              });
            }
            lastTapTime = now;
          });

          slotElement.ondragstart = (event: DragEvent) => {

            hideItemTooltip();

            if (event.dataTransfer) {
              event.dataTransfer.setData("equipped-item-slot", slotName);
              event.dataTransfer.setData("equipped-item-name", String(itemName));
              event.dataTransfer.effectAllowed = "move";
              slotElement.style.opacity = "0.5";
            }
          }

          slotElement.ondragend = () => {
            slotElement.style.opacity = "1";
          };

          slotElement.draggable = true;
          slotElement.dataset.equippedItem = String(itemName);

          const iconImage = new Image();
          iconImage.draggable = false;
          iconImage.width = 32;
          iconImage.height = 32;
          iconImage.style.pointerEvents = "none";
          iconImage.onload = () => {
            slotElement.appendChild(iconImage);
          };
          iconImage.src = iconSrc;

          setupItemTooltip(slotElement, () => itemDetails);
        } else {

          slotElement.innerHTML = String(itemName);
          slotElement.classList.remove("empty");

          slotElement.addEventListener("dblclick", () => {

            hideItemTooltip();

            const inventorySlots = inventoryGrid.querySelectorAll(".slot");
            let firstEmptySlot = -1;
            inventorySlots.forEach((invSlot, idx) => {
              if (firstEmptySlot === -1 && invSlot.classList.contains("empty")) {
                firstEmptySlot = idx;
              }
            });

            sendRequest({
              type: "UNEQUIP_ITEM",
              data: { slot: slotName, targetSlotIndex: firstEmptySlot >= 0 ? firstEmptySlot : undefined },
            });
          });

          let lastTapTime = 0;
          slotElement.addEventListener("touchend", (e) => {
            const now = Date.now();
            if (now - lastTapTime < 300) {
              e.preventDefault();

              hideItemTooltip();

              const inventorySlots = inventoryGrid.querySelectorAll(".slot");
              let firstEmptySlot = -1;
              inventorySlots.forEach((invSlot, idx) => {
                if (firstEmptySlot === -1 && invSlot.classList.contains("empty")) {
                  firstEmptySlot = idx;
                }
              });

              sendRequest({
                type: "UNEQUIP_ITEM",
                data: { slot: slotName, targetSlotIndex: firstEmptySlot >= 0 ? firstEmptySlot : undefined },
              });
            }
            lastTapTime = now;
          });

          slotElement.draggable = true;
          slotElement.dataset.equippedItem = String(itemName);

          slotElement.addEventListener("dragstart", (event: DragEvent) => {

            hideItemTooltip();

            if (event.dataTransfer) {
              event.dataTransfer.setData("equipped-item-slot", slotName);
              event.dataTransfer.setData("equipped-item-name", String(itemName));
              event.dataTransfer.effectAllowed = "move";
              slotElement.style.opacity = "0.5";
            }
          });

          slotElement.addEventListener("dragend", () => {
            slotElement.style.opacity = "1";
          });

          setupItemTooltip(slotElement, () => itemDetails);
        }
      }

      break;
    }
    case "INVENTORY":
      {
        const slots = envelope?.["slots"];

        // Ensure all items have iconUrl (convert from icon if needed)
        const assetServerUrl = data.find((item: any) => item.iconUrl)?.iconUrl?.split('/icon')?.[0] || config.ASSET_SERVER_URL;
        data.forEach((item: any) => {
          if (!item.iconUrl && item.icon) {
            item.iconUrl = `${assetServerUrl}/icon?name=${encodeURIComponent(item.icon)}`;
          }
        });

        cache.inventory = data;
        data.forEach((item: any) => {
          itemsByName.set(item.name, item);
        });

        lastInventorySlotCount = slots;
        rebuildInventoryGrid();
        // Consumables on the hotbar show how many are left.
        refreshHotbarItems();
        // What can be listed at an open auction house follows the bags.
        refreshAuction();
      }
      break;
    case "BAGS": {
      const bagData = data;
      if (!bagData) break;
      cache.bags = bagData;
      rebuildInventoryGrid();

      const QUALITY_COLORS: Record<string, string> = {
        common: '#9d9d9d', uncommon: '#1eff00', rare: '#0070dd',
        epic: '#a335ee', legendary: '#ff8000',
      };

      ['slot_1', 'slot_2', 'slot_3', 'slot_4'].forEach((slotName) => {
        const el = document.querySelector(`[data-bag-slot="${slotName}"]`) as HTMLElement;
        if (!el) return;
        const itemName = bagData[slotName] || null;
        el.innerHTML = '';
        if (itemName) {
          el.classList.remove('bag-empty');
          el.dataset.itemName = itemName;
          const itemDetails = itemsByName.get(itemName) || (cache.inventory || []).find((i: any) => i.name === itemName);
          const iconUrl = itemDetails?.iconUrl || `${config.ASSET_SERVER_URL}/icon?name=${encodeURIComponent(itemName)}`;
          const quality = itemDetails?.quality || 'common';
          el.dataset.quality = quality;
          el.style.outline = `2px solid ${QUALITY_COLORS[quality] || 'transparent'}`;
          el.style.outlineOffset = '-2px';
          createCachedImage(iconUrl).then((img) => {
            img.width = 24;
            img.height = 24;
            img.draggable = false;
            img.style.pointerEvents = 'none';
            el.appendChild(img);
          }).catch(() => {
            const img = document.createElement('img');
            img.width = 24; img.height = 24;
            img.draggable = false;
            img.src = iconUrl;
            el.appendChild(img);
          });
          const unequip = () => {
            hideItemTooltip();
            sendRequest({ type: 'BAG_UNEQUIP', data: { slot: slotName } });
          };
          el.ondblclick = unequip;
          el.ontouchend = (event) => {
            const now = Date.now();
            if (now - ((el as any)._lastTap || 0) < 300) {
              // (and no double click after it, which would ask for the same bag to be taken off twice)
              event.preventDefault();
              (el as any)._lastTap = 0;
              unequip();
            } else {
              (el as any)._lastTap = now;
            }
          };
          setupItemTooltip(el, () => {
            const n = el.dataset.itemName;
            if (!n || !cache.inventory) return null;
            return cache.inventory.find((i: any) => i.name === n) || itemsByName.get(n);
          });
        } else {
          el.classList.add('bag-empty');
          el.dataset.itemName = '';
          el.dataset.quality = '';
          el.style.outline = '';
          el.style.outlineOffset = '';
          el.ondblclick = null;
          el.ontouchend = null;
        }

        if (!(el as any)._bagDropInit) {
          (el as any)._bagDropInit = true;
          el.addEventListener('dragover', (e) => { e.preventDefault(); });
          el.addEventListener('drop', (e) => {
            e.preventDefault();
            const dropItemName = e.dataTransfer?.getData('inventory-item-name');
            const dropItemSlot = e.dataTransfer?.getData('equipment-slot');
            if (dropItemName && dropItemSlot === 'bag') {
              sendRequest({ type: 'BAG_EQUIP', data: { item: dropItemName, slot: slotName } });
            }
          });
        }
      });
      break;
    }
    case "LOOT_SPAWN": {
      const lootData = data;
      if (!lootData?.id) break;
      const existing = (cache.loot || []).findIndex((l: any) => l.id === lootData.id);
      if (existing !== -1) {
        cache.loot[existing] = lootData;
      } else {
        cache.loot.push(lootData);
      }
      if (lootData.iconUrl) {
        import("./loot.js").then(({ preloadLootIcon }) => preloadLootIcon(lootData.iconUrl));
      }
      break;
    }
    case "LOOT_DESPAWN": {
      const d = data;
      if (!d?.id) break;
      cache.loot = (cache.loot || []).filter((l: any) => l.id !== d.id);
      break;
    }
    case "LOOT_CHEST_SPAWN": {
      const d = data;
      if (!d?.id) break;
      const ex = (cache.lootChests || []).findIndex((c: any) => c.id === d.id);
      if (ex !== -1) { cache.lootChests[ex] = d; }
      else { cache.lootChests = cache.lootChests || []; cache.lootChests.push(d); }
      if (d.iconUrl) { import("./loot.js").then(({ preloadLootIcon }) => preloadLootIcon(d.iconUrl)); }
      break;
    }
    case "LOOT_CHEST_DESPAWN": {
      const d = data;
      if (!d?.id) break;
      cache.lootChests = (cache.lootChests || []).filter((c: any) => c.id !== d.id);
      break;
    }
    case "LOOT_CHEST_CONTENTS": {
      const d = data;
      if (!d?.chestId || !d?.items) break;
      import("./lootWindow.js").then(({ showLootChestPopup }) => { showLootChestPopup(d.chestId, d.items); });
      break;
    }
    case "LOAD_SKELETONS": {
      const list = Array.isArray(data?.skeletons) ? data.skeletons : [];
      import("./skeletons.js").then((m) => m.setSkeletons(list));
      break;
    }
    case "ADD_SKELETON": {
      if (!data) break;
      import("./skeletons.js").then((m) => m.addSkeleton(data));
      break;
    }
    case "REMOVE_SKELETON": {
      if (data?.id === undefined || data?.id === null) break;
      import("./skeletons.js").then((m) => m.removeSkeleton(data.id));
      break;
    }
    case "PLAYER_DIED": {
      if (!data || String(data.id) !== String(cachedPlayerId)) break;
      try {
        setSelfDead(true);
        // Mark the corpse: outlives the skeleton, guides the ghost back.
        if (data.corpse && typeof data.corpse.x === "number" && typeof data.corpse.y === "number") {
          setCorpseMarker(String(data.corpse.map || ""), data.corpse.x, data.corpse.y);
        } else {
          const self = Array.from(cache.players).find((p) => p.id === cachedPlayerId);
          const map = (window as any).mapData?.name || "";
          if (self?.position && map) setCorpseMarker(map, self.position.x, self.position.y);
        }
      } catch (e) {
        console.error("[death] setSelfDead failed:", e);
      }
      import("./input.js").then((input) => input.stopMovement()).catch((e) => {
        console.error("[death] stopMovement failed:", e);
      });
      break;
    }
    case "PLAYER_GHOST": {
      if (!data || data.id === undefined || data.id === null) break;
      const ghosted = Array.from(cache.players).find(
        (player) => String(player.id) === String(data.id)
      );
      if (ghosted) {
        ghosted.isGhost = !!data.ghost;
        ghosted.ghostTeleportPending = !!data.ghost && (data as any).pendingTeleport === true;
        if (!data.ghost) {
          ghosted.isDead = false;
        } else {
          ghosted.isDead = false;
          void resetDeathAnimation(ghosted);
        }
      }
      if (String(data.id) === String(cachedPlayerId)) {
        if (data.ghost) {
          setSelfGhost(true);
          if ("spiritHealer" in (data as any)) setSpiritHealer((data as any).spiritHealer);
          noteGhostDestination(data);
        } else clearSelfDeath();
      }
      break;
    }
    case "SPIRIT_HEALER": {
      // The Spirit Healer's look was changed in the game settings: this ghost's own healer, worn anew.
      setSpiritHealer(data as any);
      break;
    }
    case "WARP_FADE": {
      // A warp or portal to another spot on this map: no loading screen, so the screen fades to black (warpfade.ts).
      import("./warpfade.js").then((m) => m.warpFade(Number((data as any)?.ms) || 0));
      break;
    }
    case "REVIVE_OFFER": {
      showReviveOfferPopup(data);
      break;
    }
    case "TOGGLE_LOOT_EDITOR": {
      import('./looteditor.js').then((module) => { module.default.toggle(); });
      break;
    }
    case "LOOT_TABLE_LIST": {
      const d = data;
      if (!d?.tables) break;
      import('./looteditor.js').then((module) => { module.default.handleTableList(d.tables, d.items); });
      break;
    }
    case "LOOT_EDITOR_RESULT": {
      import('./looteditor.js').then((module) => { module.default.handleResult(data); });
      break;
    }
    case "QUEST_LOG": {
      import("./quest.js").then((m) => m.handleQuestLog(data));
      break;
    }
    case "QUEST_LOG_ENTRY": {
      import("./quest.js").then((m) => m.handleQuestLogEntry(data));
      break;
    }
    case "QUEST_PROGRESS": {
      import("./quest.js").then((m) => m.handleQuestProgress(data));
      break;
    }
    case "QUEST_OFFER": {
      import("./questframe.js").then((m) => m.onOffer(data));
      break;
    }
    case "QUEST_INCOMPLETE": {
      import("./questframe.js").then((m) => m.onIncomplete(data));
      break;
    }
    case "QUEST_TURN_IN_OFFER": {
      import("./questframe.js").then((m) => m.onTurnInOffer(data));
      break;
    }
    case "QUEST_COMPLETED": {
      import("./questframe.js").then((m) => m.onCompleted(data));
      break;
    }
    case "QUEST_ERROR": {
      import("./questframe.js").then((m) => m.onError(data));
      break;
    }
    case "QUEST_MARKERS": {
      import("./quest.js").then((m) => m.handleQuestMarkers(data));
      break;
    }
    case "QUEST_PLACES": {
      import("./quest.js").then((m) => m.handleQuestPlaces(data));
      break;
    }
    case "NPC_GOSSIP": {
      import("./questframe.js").then((m) => m.onGossip(data));
      break;
    }
    case "TOGGLE_QUEST_EDITOR": {
      import("./questeditor.js").then((m) => m.default.toggle());
      break;
    }
    case "QUEST_EDITOR_DATA": {
      import("./questeditor.js").then((m) => m.default.onData(data));
      break;
    }
    case "QUEST_EDITOR_RESULTS": {
      import("./questeditor.js").then((m) => m.default.onResults(data));
      break;
    }
    case "QUEST_EDITOR_RESULT": {
      import("./questeditor.js").then((m) => m.default.onResult(data));
      break;
    }
    case "QUEST_EDITOR_UPDATED": {
      import("./questeditor.js").then((m) => m.default.onUpdated(data));
      break;
    }
    case "CHAT": {
      cache.players.forEach((player) => {
        if (player.id === data.id) {

          player.chat = data.message;
          player.chatType = "normal";

          const username =
            data?.username?.charAt(0)?.toUpperCase() + data?.username?.slice(1);

          if (data.message?.trim() !== "" && username) {
            playerChatLine(chatMessages, player.isAdmin ? "admin" : "user", username, null, data, true);

            player.typing = false;
          }
        }
      });
      break;
    }
    case "TYPING": {
      cache.players.forEach((player) => {
        if (player.id === data.id) {
          player.typing = true;

          if (player.typingTimeout) {
            clearTimeout(player.typingTimeout);
          }

          player.typingTimeout = setTimeout(() => {
            player.typing = false;
          }, 3000);
        }
      });
      break;
    }
    case "STOPTYPING": {
      cache.players.forEach((player) => {
        if (player.id === data.id) {
          player.typing = false;
        }
      });
      break;
    }
    case "NPCDIALOG": {
      const npc = cache.npcs.find((npc) => npc.id === data.id);
      if (!npc) return;
      npc.dialog = data.dialog;
      break;
    }
    case "STATS": {
      const player = Array.from(cache.players).find(
        (player) => player.id === data.id
      );
      if (!player) return;
      updateXp(data.xp, data.level, data.max_xp);
      player.stats = data;
      player.max_health = data.total_max_health;
      player.max_mana = data.total_max_mana;

      if (statUI.style.display === "block" && statUI.getAttribute("data-id") === String(data.id)) {
        statLine(levelLabel, "Level", data.level);
        statLine(damageLabel, "Damage", `${data.stat_damage || 0}`);
        statLine(healingLabel, "Healing", `${data.stat_healing || 0}`);
        statLine(armorLabel, "Armor", `${data.stat_armor || 0}%`);
        statLine(critChanceLabel, "Critical Chance", `${data.stat_critical_chance || 0}%`);
        statLine(critDamageLabel, "Critical Damage", `${data.stat_critical_damage || 0}%`);
        statLine(avoidanceLabel, "Avoidance", `${data.stat_avoidance || 0}%`);
        statLine(resilienceLabel, "Resilience", `${data.stat_resilience || 0}`);
      }

      const currentPlayer = Array.from(cache.players).find(
        (p) => p.id === cachedPlayerId
      );
      if (inPartyOf(currentPlayer, player.username)) {
        updatePartyMemberStats(
          player.username,
          data.health,
          data.total_max_health,
          data.mana,
          data.total_max_mana,
          data.absorbtion
        );
      }
      break;
    }
    case "GAME_SETTINGS": {
      // Only the stored speeds change: a walk already running reads them at its next step.
      setClientSpeeds(data ?? {});
      setNpcHours(data?.npcHours);
      setGameLooks(data?.looks);
      setLootList(data);
      setEffectParticlesMax(data?.effectParticlesMax);
      setCrowdParticlesMax(data?.crowdParticlesMax);
      setShadowStrength(data?.shadows);
      setZoomLimits(data?.zoom);
      setSpeechSize(data?.speechSize);
      setPlateSize(data?.nameplate);
      setFaintPlates(data?.nameplate?.others);
      setNpcReach(data?.npcReach);
      setDragLooks(data?.drag);
      break;
    }
    case "CLIENTCONFIG": {
      const config = data?.[0];
      fpsSlider.value = config.fps;
      document.getElementById(
        "limit-fps-label"
      )!.innerText = `FPS: (${Number(fpsSlider.value) >= 240 ? "240+" : fpsSlider.value})`;
      musicSlider.value = config.music_volume || 0;
      document.getElementById(
        "music-volume-label"
      )!.innerText = `Music: (${musicSlider.value})`;
      effectsSlider.value = config.effects_volume || 0;
      document.getElementById(
        "effects-volume-label"
      )!.innerText = `Effects: (${effectsSlider.value})`;
      // (a server from before the Ambience slider sends no level: its default)
      ambienceSlider.value = String(config.ambience_volume ?? 50);
      document.getElementById(
        "ambience-volume-label"
      )!.innerText = `Ambience: (${ambienceSlider.value})`;
      // (a server from before the Weather slider sends no level: its default)
      weatherSlider.value = String(config.weather_volume ?? 60);
      document.getElementById(
        "weather-volume-label"
      )!.innerText = `Weather: (${weatherSlider.value})`;
      mutedCheckbox.checked = config.muted;
      document.getElementById(
        "muted-checkbox"
      )!.innerText = `Muted: ${mutedCheckbox.checked}`;
      // the player's levels and mute switch are on the sliders: sounds may play at them from now on (silent until here)
      audioSettingsApplied();
      // (a server from before the Auto loot setting sends none: off)
      if (autoLootCheckbox) autoLootCheckbox.checked = config.auto_loot === true;
      // (Epilepsy mode the same way: off when the server sends none)
      if (epilepsyCheckbox) epilepsyCheckbox.checked = config.epilepsy_mode === true;

      if (config.hotbar_config) {
        loadHotbarConfiguration(config.hotbar_config);
      }

      if (config.spell_cooldowns) {
        pendingSpellCooldowns = config.spell_cooldowns as Record<string, number>;
      }

      if (config.spell_lockout > 0) {
        pendingSpellLockout = Number(config.spell_lockout);
      }

      if (config.inventory_config) {

        if (typeof config.inventory_config === 'string') {
          try {
            cache.inventoryConfig = JSON.parse(config.inventory_config);
          } catch (error) {
            cache.inventoryConfig = {};
          }
        } else if (typeof config.inventory_config === 'object' && config.inventory_config !== null) {
          cache.inventoryConfig = config.inventory_config;
        } else {
          cache.inventoryConfig = {};
        }
      }
      break;
    }
    case "SELECTPLAYER": {

      if (selectedPlayerOf(data) === null) {
        const target = Array.from(cache.players).find((p) => p.targeted);
        if (target) target.targeted = false;
        cache.targetId = null;
        setFarPartyTarget(null);

        break;
      }

      cache.players.forEach((player) => {
        player.targeted = player.id === data.id;
      });
      cache.targetId = null;
      // A party member targeted in the world is also their party frame's target; anyone else is not.
      {
        const me = Array.from(cache.players).find((p) => p.id === cachedPlayerId);
        const name = String(data.username ?? "").toLowerCase();
        const inParty = Array.isArray(me?.party) && me.party.some((m: unknown) => String(m).toLowerCase() === name);
        setPartyTarget(inParty ? name : null);
        // A party member on another map or out of sight is not loaded here: the target frame shows them from this packet.
        const loaded = Array.from(cache.players).some((p) => p.id === data.id);
        setFarPartyTarget(inParty && !loaded ? data : null);
        const s = data.sprites;
        if (inParty && !loaded && s && (s.bodySprite || s.headSprite)) {
          const { initializeLayeredAnimation, wornExtras } = await import('./layeredAnimation.js');
          const anim = await initializeLayeredAnimation(
            s.mountSprite || null, s.bodySprite || null, s.headSprite || null, s.armorHelmetSprite || null,
            s.armorShoulderguardsSprite || null, s.armorNeckSprite || null, s.armorHandsSprite || null,
            s.armorChestSprite || null, s.armorFeetSprite || null, s.armorLegsSprite || null,
            s.armorWeaponSprite || null, s.animationState || 'idle_down', wornExtras(s)
          );
          setFarPartyTargetAnim(data.id, anim);
        }
      }

      break;
    }
    case "NOCLIP": {
      // Nothing to draw: the control panel shows the switch, from the server's answer to it. Kept on the player so the
      // walk is not played ahead while it is on (renderer.ts stepSelfPrediction): the walls here would stop it.
      cache.players.forEach((player) => {
        if (player.id === data?.id) player.isNoclip = !!data.isNoclip;
      });
      break;
    }
    case "STEALTH": {
      const currentPlayer = Array.from(cache.players).find(
        (player) => player.id === cachedPlayerId || player.id === cachedPlayerId
      );

      if (currentPlayer && data.id === currentPlayer.id) {
        sendRequest({
          type: "MOVEXY",
          data: "ABORT",
        });
      }

      cache.players.forEach((player) => {
        if (player.id === data.id) {
          player.isStealth = data.isStealth;
        }

        if (player.isStealth && player.targeted) {
          player.targeted = false;
        }
      });

      break;
    }
    case "UPDATESTATS": {
      const { target, stats, isCrit, username, damage, absorb } = data;

      const t = Array.from(cache.players).find(
        (player) => player.id === target
      );

      const currentPlayer = Array.from(cache.players).find(
        (player) => player.id === cachedPlayerId
      );

      if (t) {

        const oldHealth = t.stats.health;
        const newHealth = stats.health;
        const healthDiff = newHealth - oldHealth;


        const isRevive = (oldHealth <= 0 && newHealth === stats.total_max_health) ||
                         (newHealth === stats.total_max_health && healthDiff > stats.total_max_health * 0.5);

        if (healthDiff !== 0 && oldHealth > 0 && !isRevive) {

          const randomOffsetX = (Math.random() - 0.5) * 20;
          const randomOffsetY = (Math.random() - 0.5) * 10;

          t.damageNumbers.push({
            value: Math.abs(healthDiff),
            x: t.position.x + randomOffsetX,
            y: t.position.y - 30 + randomOffsetY,
            startTime: performance.now(),
            isHealing: healthDiff > 0,
            isCrit: isCrit || false,
            isMiss: false,
          });
        } else if (absorb && absorb > 0 && !isRevive) {

          const randomOffsetX = (Math.random() - 0.5) * 20;
          const randomOffsetY = (Math.random() - 0.5) * 10;

          t.damageNumbers.push({
            value: absorb,
            x: t.position.x + randomOffsetX,
            y: t.position.y - 30 + randomOffsetY,
            startTime: performance.now(),
            isHealing: false,
            isCrit: false,
            isMiss: false,
            isAbsorb: true,
          });
        } else if (damage === 0 && newHealth > 0 && oldHealth > 0 && !isRevive) {

          const randomOffsetX = (Math.random() - 0.5) * 20;
          const randomOffsetY = (Math.random() - 0.5) * 10;

          t.damageNumbers.push({
            value: 0,
            x: t.position.x + randomOffsetX,
            y: t.position.y - 30 + randomOffsetY,
            startTime: performance.now(),
            isHealing: false,
            isCrit: false,
            isMiss: true,
          });
        }

        {
          // Merge stats object (preserve existing fields)
          const oldLevel = Number(t.stats?.level) || 0;
          t.stats = { ...t.stats, ...stats };
          t.max_health = stats.total_max_health;
          t.max_mana = stats.total_max_mana;
          if (target === cachedPlayerId && Number.isFinite(Number(stats.xp)) && Number.isFinite(Number(stats.level)) && Number.isFinite(Number(stats.max_xp))) {
            updateXp(stats.xp, stats.level, stats.max_xp);
          }
          if (target === cachedPlayerId && Number.isFinite(Number(stats.level)) && Number(stats.level) !== oldLevel) {
            import("./quest.js").then((m) => m.refreshQuestViews());
          }
          if (stats.health <= 0) {
            t.isDead = true;
            t.targeted = false;
            void resetDeathAnimation(t);
          }
        }

        if (statUI.style.display === "block" && statUI.getAttribute("data-id") === String(target)) {
          // Use existing player stats for fields not included in damage packet
          const displayLevel = stats.level !== undefined ? stats.level : t.stats.level;

          statLine(levelLabel, "Level", displayLevel);
          statLine(damageLabel, "Damage", `${stats.stat_damage || 0}`);
          statLine(healingLabel, "Healing", `${stats.stat_healing || 0}`);
          statLine(armorLabel, "Armor", `${stats.stat_armor || 0}%`);
          statLine(critChanceLabel, "Critical Chance", `${stats.stat_critical_chance || 0}%`);
          statLine(critDamageLabel, "Critical Damage", `${stats.stat_critical_damage || 0}%`);
          statLine(avoidanceLabel, "Avoidance", `${stats.stat_avoidance || 0}%`);
          statLine(resilienceLabel, "Resilience", `${stats.stat_resilience || 0}`);
        }

        if (inPartyOf(currentPlayer, t.username)) {
          updatePartyMemberStats(
            t.username,
            stats.health,
            stats.total_max_health,
            stats.mana,
            stats.total_max_mana,
            stats.absorbtion ?? t.stats?.absorbtion
          );
        }
      // (also before the party's list or the player's own character is here: kept until there are frames)
      } else if (username) {

        updatePartyMemberStats(
          username,
          stats.health,
          stats.total_max_health,
          stats.mana,
          stats.total_max_mana,
          stats.absorbtion
        );
      }
      break;
    }
    case "REVIVE": {
      const target = Array.from(cache.players).find(
        (player) => player.id === data.target
      );
      if (!target) return;

      target.stats = data.stats;
      target.max_health = data.stats.total_max_health;
      target.max_mana = data.stats.total_max_mana;
      target.isDead = false;
      target.isGhost = false;
      target.ghostTeleportPending = false;
      void resetDeathAnimation(target);

      const isSelf = target.id.toString() === cachedPlayerId;

      if (isSelf) {
        clearSelfDeath();
      }

      if (!isSelf) {
        target.targeted = false;
      }

      cache.players.forEach((player) => (player.targeted = false));

      const currentPlayer = Array.from(cache.players).find(
        (player) => player.id === cachedPlayerId
      );
      if (inPartyOf(currentPlayer, target.username)) {
        updatePartyMemberStats(
          target.username,
          data.stats.health,
          data.stats.total_max_health,
          data.stats.mana,
          data.stats.total_max_mana,
          data.stats.absorbtion
        );
      }
      break;
    }
    case "UPDATE_XP": {

      if (data.id === cachedPlayerId) {
        updateXp(data.xp, data.level, data.max_xp);
      }
      break;
    }
    case "INSPECTPLAYER": {

      const previousShownId = statUI.getAttribute("data-id");

      const username = data.username.charAt(0).toUpperCase() + data.username.slice(1);
      usernameLabel!.innerText = username;

      statLine(levelLabel, "Level", data.stats.level);
      statLine(damageLabel, "Damage", `${data.stats.stat_damage || 0}`);
      statLine(healingLabel, "Healing", `${data.stats.stat_healing || 0}`);
      statLine(armorLabel, "Armor", `${data.stats.stat_armor || 0}%`);
      statLine(critChanceLabel, "Critical Chance", `${data.stats.stat_critical_chance || 0}%`);
      statLine(critDamageLabel, "Critical Damage", `${data.stats.stat_critical_damage || 0}%`);
      statLine(avoidanceLabel, "Avoidance", `${data.stats.stat_avoidance || 0}%`);
      statLine(resilienceLabel, "Resilience", `${data.stats.stat_resilience || 0}`);

      if (String(data.id) !== String(cachedPlayerId) && data.equipment) {

        const allSlots = [
          ...equipmentLeftColumn.querySelectorAll(".slot"),
          ...equipmentRightColumn.querySelectorAll(".slot"),
          ...equipmentBottomCenter.querySelectorAll(".slot"),
        ];

        allSlots.forEach((slot) => {

          removeItemTooltip(slot as HTMLElement);

          const newSlot = slot.cloneNode(false) as HTMLElement;

          const slotType = slot.getAttribute("data-slot");
          if (slotType) {
            newSlot.setAttribute("data-slot", slotType);
          }

          newSlot.innerHTML = "";
          newSlot.className = "slot empty ui";
          // cloneNode copied the previous occupant's name: an empty slot must not be linkable.
          delete newSlot.dataset.itemName;
          delete newSlot.dataset.equippedItem;

          (newSlot as any)._updateId = Date.now() + Math.random();

          slot.parentNode?.replaceChild(newSlot, slot);
        });

        const targetInventory = data.inventory || [];

        for (const [slotName, itemName] of Object.entries(data.equipment)) {
          if (!itemName) continue;

          if (slotName === 'body' || slotName === 'head') continue;

          const slotElement = document.querySelector(`.slot[data-slot="${slotName}"]`) as HTMLDivElement;
          if (!slotElement) continue;
          slotElement.dataset.itemName = String(itemName);

          let itemDetails = targetInventory.find((item: any) => item.name === itemName);

          // If item doesn't have iconUrl but has icon, generate it
          if (itemDetails && !itemDetails.iconUrl && itemDetails.icon) {
            const assetServerUrl = targetInventory.find((item: any) => item.iconUrl)?.iconUrl?.split('/icon')?.[0] || config.ASSET_SERVER_URL;
            itemDetails = {
              ...itemDetails,
              iconUrl: `${assetServerUrl}/icon?name=${encodeURIComponent(itemDetails.icon)}`
            };
          }

          if (itemDetails && itemDetails.iconUrl) {
            if (itemDetails.quality) {
              slotElement.classList.add(itemDetails.quality.toLowerCase());
              slotElement.classList.remove("empty");
            }

            createCachedImage(itemDetails.iconUrl).then((iconImage) => {
              iconImage.draggable = false;
              iconImage.width = 32;
              iconImage.height = 32;
              slotElement.appendChild(iconImage);

              setupItemTooltip(slotElement, () => itemDetails);
            });
          } else {

            slotElement.innerHTML = String(itemName);
            slotElement.classList.remove("empty");

            setupItemTooltip(slotElement, () => itemDetails);
          }
        }
      } else if (String(data.id) === String(cachedPlayerId)) {

        if (previousShownId && previousShownId !== String(cachedPlayerId)) {

          if (cache.equipment) {

            const allSlots = [
              ...equipmentLeftColumn.querySelectorAll(".slot"),
              ...equipmentRightColumn.querySelectorAll(".slot"),
              ...equipmentBottomCenter.querySelectorAll(".slot"),
            ];

            allSlots.forEach((slot) => {

              removeItemTooltip(slot as HTMLElement);

              slot.innerHTML = "";
              slot.className = "slot empty ui";

              Array.from(slot.attributes).forEach(attr => {
                if (attr.name !== "data-slot" && attr.name !== "class") {
                  slot.removeAttribute(attr.name);
                }
              });
            });

            setupEquipmentSlotHandlers();

            for (const [slotName, itemName] of Object.entries(cache.equipment)) {
              if (!itemName) continue;

              if (slotName === 'body' || slotName === 'head') continue;

              const slotElement = document.querySelector(`.slot[data-slot="${slotName}"]`) as HTMLDivElement;
              if (!slotElement) continue;
              slotElement.dataset.itemName = String(itemName);

              const inventoryData = cache.inventory || [];
              const itemDetails = inventoryData.find((item: any) => item.name === itemName);

              if (itemDetails && itemDetails.iconUrl) {

                if (itemDetails.quality) {
                  slotElement.classList.add(itemDetails.quality.toLowerCase());
                  slotElement.classList.remove("empty");
                }

                const iconSrc = itemDetails.iconUrl;

                slotElement.ondblclick = () => {

                  hideItemTooltip();

                  const inventorySlots = inventoryGrid.querySelectorAll(".slot");
                  let firstEmptySlot = -1;
                  inventorySlots.forEach((invSlot, idx) => {
                    if (firstEmptySlot === -1 && invSlot.classList.contains("empty")) {
                      firstEmptySlot = idx;
                    }
                  });

                  sendRequest({
                    type: "UNEQUIP_ITEM",
                    data: { slot: slotName, targetSlotIndex: firstEmptySlot >= 0 ? firstEmptySlot : undefined },
                  });
                };

                slotElement.ondragstart = (event: DragEvent) => {

                  hideItemTooltip();

                  if (event.dataTransfer) {
                    event.dataTransfer.setData("equipped-item-slot", slotName);
                    event.dataTransfer.setData("equipped-item-name", String(itemName));
                    event.dataTransfer.effectAllowed = "move";
                    slotElement.style.opacity = "0.5";
                  }
                };

                slotElement.ondragend = () => {
                  slotElement.style.opacity = "1";
                };

                slotElement.draggable = true;
                slotElement.dataset.equippedItem = String(itemName);

                const iconImage = new Image();
                iconImage.draggable = false;
                iconImage.width = 32;
                iconImage.height = 32;
                iconImage.style.pointerEvents = "none";
                iconImage.onload = () => {
                  slotElement.appendChild(iconImage);
                };
                iconImage.src = iconSrc;

                setupItemTooltip(slotElement, () => itemDetails);
              } else {

                slotElement.innerHTML = String(itemName);
                slotElement.classList.remove("empty");

                slotElement.addEventListener("dblclick", () => {

                  hideItemTooltip();

                  const inventorySlots = inventoryGrid.querySelectorAll(".slot");
                  let firstEmptySlot = -1;
                  inventorySlots.forEach((invSlot, idx) => {
                    if (firstEmptySlot === -1 && invSlot.classList.contains("empty")) {
                      firstEmptySlot = idx;
                    }
                  });

                  sendRequest({
                    type: "UNEQUIP_ITEM",
                    data: { slot: slotName, targetSlotIndex: firstEmptySlot >= 0 ? firstEmptySlot : undefined },
                  });
                });

                slotElement.draggable = true;
                slotElement.dataset.equippedItem = String(itemName);

                slotElement.addEventListener("dragstart", (event: DragEvent) => {

                  hideItemTooltip();

                  if (event.dataTransfer) {
                    event.dataTransfer.setData("equipped-item-slot", slotName);
                    event.dataTransfer.setData("equipped-item-name", String(itemName));
                    event.dataTransfer.effectAllowed = "move";
                    slotElement.style.opacity = "0.5";
                  }
                });

                slotElement.addEventListener("dragend", () => {
                  slotElement.style.opacity = "1";
                });

                setupItemTooltip(slotElement, () => itemDetails);
              }
            }
          }
        }

      }

      statUI.setAttribute("data-id", data.id);
      inspectClass(data.id, data.role);

      statUI.style.display = "block";

      startStatPreview(String(data.id));
      break;
    }
    case "NOTIFY": {
      showNotification(data.message, true, false, undefined, typeof data.about === "string" ? data.about : null);
      break;
    }
    case "WHISPER": {

      if (data.message?.trim() !== "" && data.username) {
        const username =
          data?.username?.charAt(0)?.toUpperCase() + data?.username?.slice(1);
        playerChatLine(chatMessages, "whisper-username", username, "whisper-message", data, false);
      }
      break;
    }
    case "PARTY_CHAT": {
      // A line from the game itself (an achievement earned, engine systems/achievements): no speaker, no bubble.
      if (data?.system) {
        systemChatLine(chatMessages, data, "party");
        break;
      }

      cache.players.forEach((player) => {
        if (player.id === data.id) {
          player.chat = data.message;
          player.chatType = "party";

          setTimeout(() => {
            const currentPlayer = Array.from(cache.players).find(p => p.id === data.id);
            if (currentPlayer?.chat === data.message && currentPlayer?.chatType === "party") {
              currentPlayer.chat = "";
              currentPlayer.chatType = "global";
            }
          }, 7000 + data.message.length * 35);
        }
      });

      if (data.message?.trim() !== "" && data.username) {
        const username =
          data?.username?.charAt(0)?.toUpperCase() + data?.username?.slice(1);
        playerChatLine(chatMessages, "party-username", username, "party-message", data, false);
      }
      break;
    }
    case "GUILD_CHAT": {
      // A line from the game itself (an achievement earned, engine systems/achievements): no speaker, no bubble.
      if (data?.system) {
        systemChatLine(chatMessages, data, "guild");
        break;
      }

      // Guild chat is only for the chat window: no bubble over the speaker in the world.
      if (data.message?.trim() !== "" && data.username) {
        const username =
          data?.username?.charAt(0)?.toUpperCase() + data?.username?.slice(1);
        playerChatLine(chatMessages, "guild-username", username, "guild-message", data, false);
      }
      break;
    }
    case "OFFICER_CHAT": {
      if (data.message?.trim() !== "" && data.username) {
        const username = data.username.charAt(0).toUpperCase() + data.username.slice(1);
        playerChatLine(chatMessages, "officer-username", username, "officer-message", data, false);
      }
      break;
    }
    case "CURRENCY": {

      if (!cachedPlayerId) break;

      const currentPlayer = Array.from(cache.players).find(
        (p) => p.id === cachedPlayerId
      );
      if (currentPlayer && data) {
        currentPlayer.currency = {
          copper: data.copper || 0,
          silver: data.silver || 0,
          gold: data.gold || 0,
        };
      }

      updateCurrencyDisplay();
      // What can be afforded at an open vendor follows the coins, and so does what a mail costs.
      refreshVendor();
      refreshTrainer();
      refreshMail();
      refreshAuction();
      break;
    }
    case "MAP_CHUNK": {

      if (data.error) {
        const chunkKey = pendingMapChunkRequests.keys().next().value;
        if (chunkKey) {
          const resolver = pendingMapChunkRequests.get(chunkKey);
          if (resolver) {
            resolver.reject(new Error(data.error));
            pendingMapChunkRequests.delete(chunkKey);
          }
        }
        break;
      }

      const chunkKey = `${data.chunkX}-${data.chunkY}`;
      const resolver = pendingMapChunkRequests.get(chunkKey);
      if (resolver) {
        resolver.resolve(data);
        pendingMapChunkRequests.delete(chunkKey);
      }
      break;
    }
    case "TILESET": {

      if (data.error) {
        const name = pendingTilesetRequests.keys().next().value;
        if (name) {
          const resolver = pendingTilesetRequests.get(name);
          if (resolver) {
            resolver.reject(new Error(data.error));
            pendingTilesetRequests.delete(name);
            tilesetChunks.delete(name);
          }
        }
        break;
      }

      if (data.chunkIndex !== undefined) {
        const tilesetName = data.name;

        if (data.chunkIndex === -1) {
          tilesetChunks.set(tilesetName, {
            chunks: new Array(data.totalChunks),
            totalChunks: data.totalChunks,
            received: 0
          });
        } else {

          const state = tilesetChunks.get(tilesetName);
          if (state) {
            state.chunks[data.chunkIndex] = data.data;
            state.received++;

            if (state.received === state.totalChunks) {
              const completeData = state.chunks.join('');
              const resolver = pendingTilesetRequests.get(tilesetName);
              if (resolver) {
                resolver.resolve({ name: tilesetName, data: completeData });
                pendingTilesetRequests.delete(tilesetName);
              }
              tilesetChunks.delete(tilesetName);
            }
          }
        }
      } else if (data.tileset) {

        const resolver = pendingTilesetRequests.get(data.tileset.name);
        if (resolver) {
          resolver.resolve(data.tileset);
          pendingTilesetRequests.delete(data.tileset.name);
        }
      }
      break;
    }
    case "DRAG_PLAYER_START": {
      if (!data || !data.id) break;
      // Held by an admin (carry.ts): they do not walk until let go. Sent again while the drag goes on.
      carries.start(data.id, performance.now());
      const held = Array.from(cache.players).find((p) => p.id === data.id);
      if (held) held.canmove = false;
      break;
    }
    case "DRAG_PLAYER_STOP": {
      if (!data || !data.id) break;
      dragEnded(data.id);
      releaseCarried(data.id, Number.isFinite(data.x) && Number.isFinite(data.y) ? { x: data.x, y: data.y } : null);
      break;
    }
    case "DRAG_UPDATE": {
      if (!data || !data.id || data.x === undefined || data.y === undefined) break;

      const draggedPlayer = Array.from(cache.players).find((p) => p.id === data.id);
      if (draggedPlayer) {
        // Update the dragged player's position
        draggedPlayer.serverPosition.x = Math.round(data.x);
        draggedPlayer.serverPosition.y = Math.round(data.y);
        draggedPlayer.position.x = Math.round(data.x);
        draggedPlayer.position.y = Math.round(data.y);
        draggedPlayer.lastServerUpdate = performance.now();
      }
      break;
    }
    case "EFFECTS": {
      const effectsList = (Array.isArray(data) ? data : (data?.effects || [])).map((e: any) => (e?.particles ? { ...e, particles: spellParticles(e.particles) } : e));
      const effectsTargetId = Array.isArray(data) ? cachedPlayerId : (data?.id ?? cachedPlayerId);

      if (effectsTargetId === cachedPlayerId) {
        updateBuffBar(effectsList);
        cache.ownSpells = new Set(effectsList.map((e: any) => String(e?.spell ?? "")).filter(Boolean));
      }

      const effectsTarget = Array.from(cache.players).find((p: any) => p.id === effectsTargetId)
        || (cache.pendingPlayers?.get(effectsTargetId) as any);
      if (effectsTarget) {
        const nowMs = Date.now();
        effectsTarget.activeEffects = withEndTimes(effectsList, nowMs);
        effectsTarget.isVanished = effectsList.some((e: any) => e.id?.startsWith && e.id.startsWith("vanish:"));
      } else if (!cache.pendingEffects.has(effectsTargetId)) {
        const nowMs = Date.now();
        cache.pendingEffects.set(effectsTargetId, withEndTimes(effectsList, nowMs));
      }
      break;
    }
    default:
      break;
  }
}

if (version) {
  const versionText = document.createElement("div");
  versionText.style.position = "fixed";
  versionText.style.bottom = "5px";
  // clear of the staff bar while it shows (--staff-bar, game.css)
  versionText.style.right = "calc(10px + var(--staff-bar, 0px))";
  versionText.style.fontSize = "14px";
  versionText.style.color = "rgba(255, 255, 255, 0.5)";
  versionText.style.zIndex = "1000";
  versionText.style.userSelect = "none";
  versionText.innerText = `v${version}`;
  document.body.appendChild(versionText);
}

let loaded: boolean = false;
let movementAllowed: boolean = false;
export let selfPlayerSpriteLoaded: boolean = false;

export function setSelfPlayerSpriteLoaded(value: boolean) {
  selfPlayerSpriteLoaded = value;
}

let _hideScreenTimer: ReturnType<typeof setTimeout> | null = null;

function waitForInitialFrames(timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    if ((window as any).__firstFrameRendered && (window as any).__minimapRendered) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve();
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    const check = () => {
      if ((window as any).__firstFrameRendered && (window as any).__minimapRendered) finish();
      else if (!done) requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
}

/**
 * Waits for the NPCs to come in (their sprites loaded and their fades done), or `timeoutMs`. Held over two frames in a
 * row: an NPC whose sprite has just loaded starts its fade only when the next frame draws it.
 */
function waitForNpcsFadedIn(timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const until = performance.now() + timeoutMs;
    let settledFrames = 0;
    const check = () => {
      const now = performance.now();
      settledFrames = npcsFadedIn(cache?.npcs || [], now) ? settledFrames + 1 : 0;
      if (settledFrames >= 2 || now >= until) resolve();
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
}

/** The longest the look-up of what a map has ready holds its cover back, ms. */
const READINESS_WAIT_MS = 150;

/** How much of the map round a LOAD_MAP's spawn this page has: all of it at hand (sent ahead while nearing the way
 *  there: map.ts preloadChunks), some of it ("near": at hand or kept from before), or none. */
async function arrivalReadiness(data: any): Promise<"here" | "near" | "far"> {
  const name = data?.name || "", tile = data?.tilewidth || 32;
  const sizes: Record<number, number> = { 16: 64, 32: 32, 64: 16 };
  const size = sizes[tile] || 32, px = size * tile;
  const cx = Math.floor((data?.spawnX || 0) / px), cy = Math.floor((data?.spawnY || 0) / px);
  const lastX = Math.ceil((data?.width || 0) / size) - 1, lastY = Math.ceil((data?.height || 0) / size) - 1;
  const reachX = Math.ceil((window.innerWidth + px * 2) / px / 2), reachY = Math.ceil((window.innerHeight + px * 2) / px / 2);
  const ahead = (window as any).__preloadedMaps?.[name];
  const held = !ahead?.version || ahead.version === String(data?.mapVersion || "") ? ahead?.loadedChunks : null;
  const missing: Array<Promise<boolean>> = [];
  let some = false;
  for (let y = Math.max(0, cy - reachY); y <= Math.min(lastY, cy + reachY); y++) {
    for (let x = Math.max(0, cx - reachX); x <= Math.min(lastX, cx + reachX); x++) {
      if (held?.has(`${x}-${y}`)) some = true;
      else missing.push(isChunkCached(name, x, y));
    }
  }
  if (some && missing.length === 0) return "here";
  if (some) return "near";
  const kept = await Promise.race([
    Promise.all(missing).then((found) => found.some(Boolean)),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), READINESS_WAIT_MS)),
  ]);
  return kept ? "near" : "far";
}

/** Covers the game for a map change, with a fade to black or the loading screen, and resolves once it is on screen. */
async function coverForLoad(black: boolean): Promise<void> {
  const { loadingScreen, progressBar } = await import('./ui.js');
  if (_hideScreenTimer) {
    clearTimeout(_hideScreenTimer);
    _hideScreenTimer = null;
  }
  if (black) {
    if (loadingScreen) loadingScreen.style.display = 'none';
    document.getElementById('map-transition-overlay')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'map-transition-overlay';
    overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:#000;z-index:99999;opacity:0;transition:opacity 0.3s;pointer-events:none;';
    document.body.appendChild(overlay);
    void overlay.offsetHeight;
    overlay.style.opacity = '1';
    await new Promise((resolve) => setTimeout(resolve, 350));
  } else if (loadingScreen) {
    loadingScreen.style.transition = "0s";
    loadingScreen.style.display = "flex";
    loadingScreen.style.opacity = "1";
    if (progressBar) progressBar.style.width = "0%";
  }
  await painted();
}

/** Resolves once what the page shows now has been painted (a tab out of sight paints nothing: a moment later). */
function painted(): Promise<void> {
  return new Promise((resolve) => {
    const late = setTimeout(resolve, 100);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(late);
      resolve();
    }));
  });
}

async function hideLoadingScreen() {
  const { loadingScreen, progressBar, progressBarContainer, setLoadingHint } = await import('./ui.js');

  setLoadingHint("First frames");
  await waitForInitialFrames(5000);
  setLoadingHint("NPCs");
  await waitForNpcsFadedIn(NPC_LONGEST_ARRIVAL_MS);

  const isMobile = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  if (isMobile) {
    await new Promise(resolve => setTimeout(resolve, 2000));
  }

  const transitionOverlay = document.getElementById('map-transition-overlay');
  // The map is shown: a player who came out of a portal walks out of it, and it flashes (portaltransit.ts), once the
  // black fade or the loading screen has mostly lifted.
  const covered = transitionOverlay ? "fade" : loadingScreen && loadingScreen.style.display !== "none" ? "loading" : null;
  void import("./portaltransit.js").then((m) => m.transit.reveal(performance.now() + m.shownAfter(covered)));
  if (transitionOverlay) {
    transitionOverlay.style.transition = 'opacity 0.4s';
    transitionOverlay.style.opacity = '0';
    setTimeout(() => transitionOverlay.remove(), 400);
  }

  if (loadingScreen) {
    // Unlock player movement exactly as the loading screen begins to fade out.
    movementAllowed = true;

    loadingScreen.style.transition = "1s";
    loadingScreen.style.opacity = "0";
    if (_hideScreenTimer) clearTimeout(_hideScreenTimer);
    _hideScreenTimer = setTimeout(() => {
      _hideScreenTimer = null;
      if (loadingScreen) {
        loadingScreen.style.display = "none";
        if (progressBar) progressBar.style.width = "0%";
        if (progressBarContainer) progressBarContainer.style.display = "block";
      }
    }, 1000);
  } else {
    // No loading screen element; unlock immediately so the game stays playable.
    movementAllowed = true;
  }
}

function getIsLoaded() {
  return loaded;
}

function getMovementAllowed() {
  if (isLoggingOut()) return false;
  return movementAllowed && !cutsceneHoldsInput();
}

/** A despawn or NPC unload kept back while the local player walks on into a portal, and then until the map being
 *  left goes (leavehold.ts): true when kept. */
async function heldLeave(leave: Leave): Promise<boolean> {
  const { transit } = await import("./portaltransit.js");
  const left = transit.walkInLeft(performance.now());
  if (!leaveHold.hold(leave, left)) return false;
  if (left > 0) setTimeout(() => applyLeaves(leaveHold.walkEnded()), left);
  return true;
}

/** What was kept back leaves: the player objects as they were held (one spawned again since is a new object, kept). */
function applyLeaves(leaves: Leave[]) {
  for (const leave of leaves) {
    if ("player" in leave) cache.players.delete(leave.player as any);
    else if (cache?.npcs) {
      const drop = new Set(leave.npcs);
      cache.npcs = cache.npcs.filter((n: any) => !drop.has(n.id));
    }
  }
}

/** Waits until the map has loaded. At once when it has: the messages are handled one at a time (receiveLoop), so a wait
 *  here holds up all those after it, and in a tab out of sight the browser runs a timer only once a second or less often,
 *  which piled them up to be caught up on when the player came back. */
async function isLoaded() {
  if (loaded) return;
  await new Promise<void>((resolve) => {
    const interval = setInterval(() => {
      if (loaded) {
        clearInterval(interval);
        resolve();
      }
    }, 10);
  });
}

initializeSocket();

// The network overlay's round trip pings (F3, netmenu.ts), answered by the server's PONG.
setPingSender((data) => sendRequest({ type: "PING", data }));

async function openAnimationDB() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("AnimationCache", 1);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains("animations")) {
        db.createObjectStore("animations");
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getAnimationFromDB(
  name: string
): Promise<Uint8Array | undefined> {
  const db = await openAnimationDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("animations", "readonly");
    const store = tx.objectStore("animations");
    const req = store.get(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveAnimationToDB(name: string, data: Uint8Array) {
  const db = await openAnimationDB();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction("animations", "readwrite");
    const store = tx.objectStore("animations");
    const req = store.put(data, name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

setupEquipmentSlotHandlers();

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      await (navigator as any).wakeLock.request('screen');
    }
  } catch (e: any) {
    console.warn("Wake Lock request failed:", e.message);
  }
}

document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && loaded) {
    await requestWakeLock();
  }
});

window.addEventListener('beforeunload', () => {
  (window as any).tileEditor?.toggle();
  (window as any).particleEditor?.toggle();
  (window as any).npcEditor?.toggle();
});

(window as any).__socketModule = {
  sendRequest,
  pendingMapChunkRequests
};

// Periodic inventory slot flush (every 60s, matching server save loop)
let _inventoryFlushInterval: any = null;
function startInventoryFlushInterval() {
  if (_inventoryFlushInterval) return;
  _inventoryFlushInterval = setInterval(() => {
    flushInventorySlots();
  }, 60000);
}

window.addEventListener('beforeunload', () => {
  flushInventorySlots();
});

export { sendRequest, sendViewSizeSoon, leaveForCharacterList, cachedPlayerId, getIsLoaded, getMovementAllowed, getHandoffGap, getWalkAtSwitch, getGapReports, gapWalkStarted, noteGapFrame, finishGapWalk, gapFrameMs, handoffPace, itemsByName, showNotification };
(window as any).itemsByName = itemsByName;


const preloadedNpcs = new Map<string, any[]>();
const npcMapKey = (m: any) => String(m ?? "").replace(".json", "");

/** Stops of walking NPCs told before the NPC was made, by its id. */
const walkedBeforeMade = new Map<number, WalkAnchor>();

function addStreamedNpc(npcData: any) {
  if (!npcData) return;
  const current = npcMapKey((window as any).mapData?.name);
  if (npcData.map != null && current && npcMapKey(npcData.map) !== current) {
    const key = npcMapKey(npcData.map), held = preloadedNpcs.get(key) ?? [];
    // (sent ahead again, on nearing the way there once more: as it is now)
    const at = held.findIndex((n: any) => n.id === npcData.id);
    if (at >= 0) held[at] = npcData;
    else held.push(npcData);
    preloadedNpcs.set(key, held);
    return;
  }
  handoffHeld?.seenNpcs.add(npcData.id);
  const made = cache.npcs.find((n: any) => n.id === npcData.id);
  if (made) {
    // Sent again (a map entered anew, another node): it stands where the server has it now.
    if (made.walk && npcData.walk) made.walkAnchor = npcData.walkAnchor ?? null;
    return;
  }
  if (npcData.walk) npcData.walkAnchor = latestAnchor(npcData.walkAnchor, walkedBeforeMade.get(Number(npcData.id)));
  walkedBeforeMade.delete(Number(npcData.id));
  if (npcData.particles) {
    npcData.particles = resolveParticles(npcData.particles);
  }
  createNPC(npcData);
}

function applyPreloadedNpcs() {
  const key = npcMapKey((window as any).mapData?.name), held = preloadedNpcs.get(key);
  preloadedNpcs.clear();
  if (held) for (const npcData of held) addStreamedNpc(npcData);
}

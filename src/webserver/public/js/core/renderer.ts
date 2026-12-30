import { dropLook, EFFECT_Z, effectsOn, effectsOverGround, lookOn, noteWay, wornOn, type EffectSource, type GroundEffect, latest, shareCrowd, shareGround } from "./effectparticles.js";
import { hidesLook, isLook, lookParticles, showingLooks } from "./classlooks.js";
import { anySmoldering, drawSmoldering, groundWithParticles, smolderAt } from "./bossareas.js";
import { smolders } from "./particlecut.js";
import { renderFlagHint } from "./battleground.js";
import { battleFires } from "./battlestate.js";
import { getIsLoaded, getMovementAllowed, getHandoffGap, getWalkAtSwitch, getGapReports, gapWalkStarted, noteGapFrame, finishGapWalk, gapFrameMs, handoffPace, cachedPlayerId, sendRequest, releaseCarried } from "./socket.js";
import { setLiveWeather, setLiveWeatherType } from "./liveweather.ts";
import { advanceSelf, applyEase, speedMultiplierOf, blockedAt, gapDirection, gapSampleTime, gapStepMs, releaseHeld, stepWalkMs } from "./handoffwalk.js";
import { getIsKeyPressed, getStickDirection, pressedKeys, setIsMoving, getIsMoving } from "./input.js";
import Cache from "./cache.ts";
import { renderNpcInteractBadge, stepNpcWalk, tickNpcGossip } from "./npc.js";
import { glowsOwn, restGlows, glowsUnder } from "./glowqueue.js";
import { clearLayer } from "./layerclear.js";
import { frameDrawn } from "./drawnframe.js";
import { setSpriteView } from "./spriteview.js";
import { drawSignsOn, drawUnderCovers, drawUnderCoversOn } from "./undercovers.js";
import { smokeReach } from "./bodysmoke.js";
import { getNearestNpcId, canInteractWith } from "./quest.js";
import { stepCreatures, drawCreature, drawCreatureAgain, creatureEffects, creatureHost, drawMarkedGround, drawFloatingTexts, creatureFeetY, parseCreatureTarget, creaturePositionFor, creatures, creatureAt, CLICK_SLOP, FEET_FRACTION, targetArrowFor } from "./creature.js";
import { drawTargetArrow, TARGET_ARROWS } from "./targetmarker.js";
import { backToFront, PLAYER_FEET, type Standing } from "./depthorder.js";
import { trailsOf } from "./smokedepth.js";
import { signsWait, takePlates, takeSigns, typingSpot } from "./overheadplate.js";
import { drawTypingCloud } from "./typingcloud.js";
import { heightOn, sizeOf } from "./playersize.js";
import { updateUnitFrames } from "./targetframe.js";
import { dropDistantTarget } from "./creatureinput.js";
import { renderCreatureEditorOverlays, renderThreatPanel } from "./creaturedebug.js";
import { renderGatherHint, renderGatherPreviewArea, standingGatherNodes } from "./gathering.js";
import { renderFishing } from "./fishing.js";
import { renderFootprints } from "./footprints.js";
import { drawStoneShadows, standingStones } from "./summonstones.js";
import { drawStanding, renderDungeonPortalGround, setPortalWalkers, standingDungeonPortals, type PortalWalker } from "./portalfx.js";
import { stopAfterMapLoad } from "./mapstop.js";
import { carries, FOLLOW_MS, FOLLOW_OWN_MS, glide } from "./carry.js";
import { ownDragPoint, stepPlayerDrag } from "./playerdrag.js";
import { facingOf } from "./facing.js";
import { ChargeWalk, selfCharging, selfPrediction, selfStunned } from "./selfpredict.js";
import { chestsOn } from "./chestblock.js";
import { cameraHeight, hotbarCover } from "./hotbarcover.js";
import { heldThroughWarp, portalRects, steerWaitPose, steerWalkInPose, steerWalkOutPose, transit, type PortalRect } from "./portaltransit.js";
import { renderBodyHint, renderCorpseLootHint, updateCreatureLootProximity } from "./creatureloot.js";
let weatherType = null as string | null;
let currentWeatherData = null as any; // Store full weather object for wind speed
const cache = Cache.getInstance();
import { showBarValue, updateHealthBar, updateManaBar, updateAbsorptionBar } from "./ui.js";
import { updateWeatherCanvas, weather, updateWeatherSound } from './weather.ts';
import { stepTornadoes, standingTornadoes, drawTornadoesOverCovers } from './tornado.ts';
/** How often (ms) the rain and wind sounds are brought in line with the weather. */
const WEATHER_SOUND_EVERY = 100;
import { updateNpcSounds, soundCenterRadius } from './npcsounds.ts';
import { getShadowParams, SHADOW_MAX_OFFSET } from './shadows.js';
import { renderMapPass, setShadowMaxOffset } from './glmap/index.js';
import { clearGameCanvas, worldContext } from './gamecanvas.js';
import { renderLoot, renderLootInteractionHint } from './loot.js';
import { renderSkeletons } from './skeletons.js';
import { isSelfDead, isSelfGhost, isReleaseHidden, tickDeathOffer, tickReleaseCinematic, tickCorpseMarker, tickDeathWisps, tickGraveyardOffer, worldGrey } from './death.js';
import { tickQuestMarkers } from './questmarkers.js';
import { drawSpiritHealer, spiritHealerHere } from './spirithealer.js';
import { litLayers, renderLightMap } from './lightmap.js';
import { skylight } from './skylight.js';
import { lightDue } from './lightrate.js';
import { applyWorldTransform, betweenPixels, screenToWorld, snappedPixels, snapWorld, stepWorldZoom, worldOffset, viewWidth, viewHeight, userZoom, worldZoom } from './worldzoom.js';
import { updateTileSounds } from './tilesounds.js';
import { waveWind } from './tilewaves.js';
import { groundCover, snowCoverOn } from './snowcover.js';
import { drawReflections, mapReflects, type Mirrored } from './reflection.js';
import { tilesetKey } from './tilesounds.js';
import { windGust } from './windgust.js';
import { tickCutscene, cutsceneCamera, cutsceneHidesPlayer, cutsceneHidesCreatures, cutsceneHidesHud, drawCutsceneLayer } from './cutscene.js';
import { drawDuelOverlay } from './duel.ts';
import { captureFrame, setFrameDrawer } from './cutscenecapture.js';
import { chatInput } from "./chat.js";
import { friendsListSearch } from "./friends.js";
import { animationManager } from "./animationStateManager.js";
import { updateLayeredAnimation, changeLayeredAnimation, warmPoses, setGhostPose } from "./layeredAnimation.js";
import { gapPose } from "./gappose.js";
import { extraDelay, renderTime, pushSample, pushPredicted, getLateness, positionAt, needsPositionSample, seedSamples, type MoveSample } from "./movementsmoothing.js";
let lastDirection = "";
let cameraX: number = 0, cameraY: number = 0, lastFrameTime: number = 0;
let smoothMapX: number = 0, smoothMapY: number = 0;
/** How much of a screen pixel WebGL moves the world by this frame (worldzoom.ts betweenPixels). */
let worldShift = { x: 0, y: 0 };
let cameraInitialized: boolean = false;
// Free-pan editor camera state (used only while the tile editor is active).
let editorCameraX: number = 0, editorCameraY: number = 0;
let editorCameraInitialized: boolean = false;

// Chunk load time tracking for fade-in effect
const chunkLoadTimes = new Map<string, number>();
const CHUNK_FADE_DURATION = 0.5; // Fade duration in seconds

// Tileset lookup cache for fast tile->tileset resolution

import { countFrame } from "./fpscounter.js";
import { EvenFrames, frameTime } from "./frameclock.js";
import { noteFrame } from "./framereport.js";
import { isWebkit } from "./renderpath.js";
import { FAR, HARM, HEAL, drawGlow, placeOn, type Color } from "./aoeground.js";
import { beginBodies, endBodies } from "./bodylook.js";
import { fadeNames } from "./namefade.js";
import { hoverOver, mouseSpot } from "./hoverlight.js";
import { npcAt } from "./npcpick.js";
import { playerAt } from "./playerpick.js";
import { colorOf } from "./glworld/color.js";
import { canvas, ctx, ghostCanvas, ghostCtx, aboveCanvas, aboveCtx, castbarCanvas, castbarCtx, debugLayerCanvas, debugLayerCtx, fpsSlider, healthBar, manaBar } from "./ui.js";
import { editorOverlays } from "./editoroverlays.js";
import { drawTrail, leaveTrail, shareTrails } from "./projectiletrail.js";

// Frame pacing: the measured display refresh interval (ms), from rAF deltas.
let rafInterval = 1000 / 60;
let lastRafTime = 0;
let rafsSinceRender = 0;
/** Safari's times for its frames are rough (frameclock.ts). */
const evenFrames = isWebkit(navigator.userAgent) ? new EvenFrames() : null;

/** From the plate over a target's head up to the tip of its arrow. */
const ARROW_OVER_PLATE = 4;

function updateRemotePlayerInterpolation(player: any, deltaSeconds: number) {
  if (!player || !player.lastServerUpdate) return;
  if (player.id === cachedPlayerId) return;

  const dx = player.serverPosition.x - player.position.x;
  const dy = player.serverPosition.y - player.position.y;
  const distance = Math.sqrt(dx * dx + dy * dy);

  const threshold = 5;
  const lerpFactor = 0.2 * deltaSeconds * 60;
  if (distance > threshold) {
    player.position.x = Math.round(player.position.x + dx * lerpFactor);
    player.position.y = Math.round(player.position.y + dy * lerpFactor);
  }
}

// The map's portal rectangles, made again when its portals change (portaltransit.ts).
let transitPortals: { raw: unknown; map: string; rects: PortalRect[] } | null = null;
// The local player's trips through a portal seen so far: each one holds the keys held through it (HeldKeys).
let heldWarps = 0;
const chargeWalk = new ChargeWalk();

/** Shows this frame's players to the portal transit tracker (who goes into a portal and who comes out of one), and
 *  poses those walking out of one. */
function observeTransit(players: any[], now: number): void {
  const map = String(window.mapData?.name ?? "");
  const raw = (window.mapData as any)?.dungeonPortals;
  if (!transitPortals || transitPortals.raw !== raw || transitPortals.map !== map) transitPortals = { raw, map, rects: portalRects(raw, map) };
  const seen = [];
  for (const p of players) {
    const at = p?.position ?? p?.renderPosition, drawn = p?.renderPosition ?? p?.position;
    if (p?.id == null || !at || !drawn) continue;
    seen.push({ id: String(p.id), x: at.x, y: at.y, dx: drawn.x, dy: drawn.y, ref: p, fast: speedMultiplierOf(p) });
  }
  transit.observe({ map, now, localId: cachedPlayerId ? String(cachedPlayerId) : null, portals: transitPortals.rects, players: seen });
  for (const p of seen) {
    const walk = transit.walkOutOf(p.id);
    if (walk && now >= walk.at) steerWalkOutPose(p.ref, walk, now, changeLayeredAnimation);
  }
}

/** Players an admin drags are drawn gliding after the hand, not at the server's points (carry.ts). Before the camera, which
 *  keeps with the local player while they are the one dragged. */
function glideCarried(players: any[], now: number): void {
  for (const id of carries.lapsed(now)) releaseCarried(id, null);
  stepPlayerDrag(now);
  for (const p of players) {
    if (p?.id == null || !p.position || !p.renderPosition) continue;
    const held = carries.has(p.id);
    if (held) p.canmove = false;
    const own = ownDragPoint(p.id);
    const at = held ? glide.follow(p.id, p.renderPosition, own ?? p.position, now, own ? FOLLOW_OWN_MS : FOLLOW_MS) : glide.settle(p.id, p.renderPosition, now);
    if (at) { p.renderPosition.x = at.x; p.renderPosition.y = at.y; }
  }
}

/** Who a click would pick now: a creature before an NPC, and that before a player. */
function underMouse(): any | null {
  const spot = mouseSpot();
  if (!spot || (window as any).tileEditor?.isActive || cache.groundTargetingSpell) return null;
  const { x, y } = screenToWorld(spot.x, spot.y);
  return creatureAt(x, y, false, CLICK_SLOP) ?? creatureAt(x, y, true, CLICK_SLOP) ?? npcAt(cache.npcs, x, y) ?? playerAt(x, y);
}

/** Draws a player as if they stood at (x, y): on a walk into or out of a portal (portaltransit.ts). */
function showAt(p: any, x: number, y: number, into: CanvasRenderingContext2D, currentPlayer: any): void {
  const was = p.renderPosition;
  p.renderPosition = { x, y };
  try { p.show(into, currentPlayer); } finally { p.renderPosition = was; }
}

/** The map the local player's walk is played on (selfpredict.ts): another map starts it again from the server's point. */
let predictedMap: string | null = null;
/** The walk pose last set here for the local player and when, so a pose still loading is not asked for again each frame. */
let localPose = "";
let localPoseAt = 0;

/**
 * The local player's walk, played here at once (selfpredict.ts): on while the player can move, not in a cluster handoff
 * gap (handoffwalk.ts walks that), not dead. Off, the player is drawn from the server's points as before.
 */
/** The handoff gap had the walk played here last frame: its end sends the held walk to the new node. */
let gapPredicted = false;

/** The walk keys held, "" while typing in chat. */
function heldWalk(): string {
  return document.activeElement !== chatInput && document.activeElement !== friendsListSearch ? gapDirection(pressedKeys, getStickDirection()) : "";
}

/**
 * Whether the walk is played here through a handoff gap: when the new node walks the gap as it is reported
 * (getGapReports). The walk goes on as before the gap, with no freeze while the player moves to the other node.
 */
function predictsGap(): boolean {
  return getHandoffGap() && getGapReports();
}

/** The walk played here has just started: the keys held go on walking, unless they were held through a portal. */
let walkToResume = false;

/** A walk key held through a handoff or a warp: walked here at once and sent numbered, so the walk goes on (not an idle
 *  pose until the next key) and the node, a new one after a handoff, answers it numbered. `keys` are those that walk. */
function resumeWalk(keys: Set<string>): void {
  if (!walkToResume) return;
  walkToResume = false;
  if (!selfPrediction.active || document.activeElement === chatInput || document.activeElement === friendsListSearch) return;
  const stick = getStickDirection(), held = gapDirection(keys, heldThroughWarp.stickFree(!!stick) ? stick : "");
  if (held) sendRequest({ type: "MOVEXY", data: held.toUpperCase() });
}

function stepSelfPrediction(currentPlayer: any, dtMs: number, now: number): void {
  const map = window.mapData ? String(window.mapData.name ?? "") : null;
  const gap = predictsGap();
  const on = map !== null && ((getMovementAllowed() && !getHandoffGap()) || gap) && !isSelfDead() && !!currentPlayer?.position;
  if (!on || predictedMap !== map) {
    if (selfPrediction.active) {
      selfPrediction.stop();
      // Drawn from the server's points from here: they start where the player stands.
      if (currentPlayer?.position) currentPlayer.moveSamples = seedSamples(currentPlayer.position.x, currentPlayer.position.y, now);
    }
    localPose = "";
    predictedMap = on ? map : null;
    if (!on) return;
  }
  if (!selfPrediction.active) {
    // Eased from where the player is drawn (the gap walk of a handoff): a restart does not snap.
    selfPrediction.start(currentPlayer.position.x, currentPlayer.position.y, now, currentPlayer.renderPosition);
    // (sent this frame once a trip through a portal has been seen, which lets go of the keys held: resumeWalk)
    walkToResume = true;
  }
  if (gap) {
    // The node takes no moves in the gap (it is reported to it, socket.ts noteGapFrame): the keys held walk here, and
    // the node to come has numbered nothing of this walk yet.
    if (!gapPredicted) selfPrediction.numbered = false;
    const held = heldWalk();
    if (held !== selfPrediction.direction) selfPrediction.input(held, now, currentPlayer);
  } else if (gapPredicted) {
    // The gap is over: the held walk is sent numbered, with where the walk has the player (h: 1), so the new node walks
    // it on from there when near (the engine's handoffAgreementPx) and answers it numbered: no slip back after the swap.
    const held = heldWalk();
    if (held) {
      const q = selfPrediction.input(held, now, currentPlayer);
      sendRequest({ type: "MOVEXY", data: { d: held.toUpperCase(), q, x: Math.round(selfPrediction.x), y: Math.round(selfPrediction.y), h: 1 } });
    }
  }
  gapPredicted = gap;
  // What the engine stops the walk for that the map does not show: chests, and a stun or a drag holding the player.
  selfPrediction.chests = chestsOn(Cache.getInstance().lootChests, map);
  selfPrediction.frozen = currentPlayer.canmove === false || selfStunned(currentPlayer, Date.now());
  selfPrediction.advance(dtMs, now, window.mapData, currentPlayer);
  // A walk input the server did not answer in time is sent again, numbered anew (not in a gap: no node takes it).
  if (!gap && selfPrediction.takeResend(now)) {
    const walking = selfPrediction.walking();
    if (walking) sendRequest({ type: "MOVEXY", data: walking.toUpperCase() });
  }
  currentPlayer.position.x = Math.round(selfPrediction.x);
  currentPlayer.position.y = Math.round(selfPrediction.y);
  const drawn = selfPrediction.drawn(now);
  if (!currentPlayer.renderPosition) currentPlayer.renderPosition = { x: drawn.x, y: drawn.y };
  else {
    currentPlayer.renderPosition.x = drawn.x;
    currentPlayer.renderPosition.y = drawn.y;
  }
  // Walking or standing as the walk here is (a key held into a wall stands), not when the server says so a trip later.
  const animation = currentPlayer.layeredAnimation;
  if (animation) {
    const walking = selfPrediction.walking() && selfPrediction.movedWithin(now, 100) ? selfPrediction.walking() : "";
    const pose = gapPose(animation.currentAnimationName, walking);
    if (pose && (pose !== localPose || now - localPoseAt > 250)) {
      localPose = pose;
      localPoseAt = now;
      currentPlayer.lastDirection = pose.slice(pose.indexOf("_") + 1);
      currentPlayer.animation = null;
      void changeLayeredAnimation(animation, pose);
    } else if (!pose) {
      localPose = "";
    }
  }
}

function smoothPlayerRenderPositions(players: any[], now: number) {
  const at = renderTime(now);
  for (const player of players) {
    if (!player?.position) continue;
    // The local player's walk is played here (stepSelfPrediction).
    if (player.id === cachedPlayerId && selfPrediction.active) continue;
    const samples: MoveSample[] = player.moveSamples ??= [];
    const last = samples[samples.length - 1];
    if (needsPositionSample(last, player.position, now)) {
      if (last && player.id === cachedPlayerId && getHandoffGap()) {
        pushPredicted(samples, player.position.x, player.position.y, gapSampleTime(now, last.t, getLateness(), stepWalkMs(last, player.position.x, player.position.y, speedMultiplierOf(player))));
      } else if (last?.held && player.id === cachedPlayerId) {
        // A held spot timed out: the real position is behind it, reached at the walking speed, not as a step back.
        releaseHeld(samples, player.position.x, player.position.y, at, speedMultiplierOf(player));
      } else {
        pushSample(samples, player.position.x, player.position.y, last ? last.t + 0.01 : now);
      }
    }
    const behind = player.id === cachedPlayerId ? 0 : extraDelay(player.moveExtra ??= { ms: 0, goal: 0, at: now }, samples, now);
    const smoothed = positionAt(samples, at - behind)!;
    // The local player's difference to the new node's position after a handoff is eased out (handoffwalk.ts).
    const eased = player.handoffEase && player.id === cachedPlayerId ? applyEase(player, smoothed, now) : smoothed;
    // For a second after a handoff in which the client walked the player, the draw is played at the walking pace (handoffwalk.ts HandoffPace).
    const p = player.id === cachedPlayerId ? handoffPace.stepFor(eased, now, pressedKeys, getStickDirection(), speedMultiplierOf(player), (x, y) => !player.isNoclip && blockedAt(window.mapData, x, y)) : eased;
    if (!player.renderPosition) {
      player.renderPosition = { x: p.x, y: p.y };
    } else {
      player.renderPosition.x = p.x;
      player.renderPosition.y = p.y;
    }
  }
}

declare global {
  interface Window {
    mapData?: any;
  }
}

const loadedChunksSet = new Set<string>();
const pendingChunks = new Set<string>();
// Chunks asked for that came back with none (off the map, or nothing there).
const noChunk = new Set<string>();
let pendingRequest: boolean = false;

// Bumped when the tracking is cleared (a map change): a request asked for before then is not counted after it.
let chunkTrackingGeneration = 0;

function clearChunkTracking() {
  chunkTrackingGeneration++;
  loadedChunksSet.clear();
  pendingChunks.clear();
  noChunk.clear();
  chunkLoadTimes.clear();
  frameVisibleChunksCache = null;
}

function deleteChunkTracking(chunkKey: string) {
  loadedChunksSet.delete(chunkKey);
  chunkLoadTimes.delete(chunkKey);
}

let bottomCover = 0, bottomCoverOf = "", bottomCoverAt = 0;
function coveredBottom(): number {
  const indoors = window.mapData?.interior === true;
  const of = `${window.innerWidth}x${window.innerHeight}|${document.body.className}|${indoors}`;
  const now = performance.now();
  if (of === bottomCoverOf && now - bottomCoverAt < 1000) return bottomCover;
  bottomCoverOf = of;
  bottomCoverAt = now;
  // (in a house the thumb stick counts too: a corner of the room can lie under it)
  bottomCover = Math.max(...(indoors ? ["hotbar", "virtual-joystick-container"] : ["hotbar"])
    .map((id) => hotbarCover(document.getElementById(id)?.getBoundingClientRect(), window.innerHeight)));
  return bottomCover;
}

/** WebGL draws the weather with the world, over what is drawn by then. */
let weatherWaits = false;
function drawWeather(): void {
  if (worldContext()) weatherWaits = true;
  else if (weatherType) weather(weatherType, currentWeatherData);
}

function updateCamera(currentPlayer: any, deltaTime: number, focus?: { x: number; y: number }) {
  if (!getIsLoaded()) return;

  const tileEditor = (window as any).tileEditor;
  if (tileEditor?.isActive && window.mapData) {
    if ((window as any).__resetEditorCamera) {
      const arriveX = Number(window.mapData.spawnX), arriveY = Number(window.mapData.spawnY);
      editorCameraX = Number.isFinite(arriveX) && arriveX !== 0 ? arriveX : cameraX;
      editorCameraY = Number.isFinite(arriveY) && arriveY !== 0 ? arriveY : cameraY;
      editorCameraInitialized = true;
      (window as any).__resetEditorCamera = false;
    } else if (!editorCameraInitialized) {
      editorCameraX = cameraX;
      editorCameraY = cameraY;
      editorCameraInitialized = true;
    }
    cameraX = editorCameraX;
    cameraY = editorCameraY;
    smoothMapX = cameraX;
    smoothMapY = cameraY;

    updateNpcSounds(cameraX, cameraY); // (heard from the editor's camera while the map is edited)
    if (weatherType) {
      updateWeatherCanvas(cameraX, cameraY);
      drawWeather();
    }
    return;
  }
  editorCameraInitialized = false;

  const shot = cutsceneCamera();
  if (shot && window.mapData) {
    const mapWidth = window.mapData.width * window.mapData.tilewidth;
    const mapHeight = window.mapData.height * window.mapData.tileheight;
    const halfViewportWidth = viewWidth() / 2;
    const halfViewportHeight = viewHeight() / 2;
    cameraX = Math.max(halfViewportWidth, Math.min(mapWidth - halfViewportWidth, shot.x));
    cameraY = mapHeight < halfViewportHeight * 2 ? mapHeight / 2 : Math.max(halfViewportHeight, Math.min(mapHeight - halfViewportHeight, shot.y));
    smoothMapX = cameraX;
    smoothMapY = cameraY;

    updateNpcSounds(cameraX, cameraY);
    if (weatherType) {
      updateWeatherCanvas(cameraX, cameraY);
      drawWeather();
    }
    return;
  }

  if (currentPlayer && window.mapData) {
    // (on a walk through a portal, where the walk draws them: portaltransit.ts cameraAt)
    const targetX = (focus ?? currentPlayer.renderPosition).x;
    const targetY = (focus ?? currentPlayer.renderPosition).y;

    cameraX = targetX;
    cameraY = targetY;

    const mapWidth = window.mapData.width * window.mapData.tilewidth;
    const mapHeight = window.mapData.height * window.mapData.tileheight;
    // the world in view at the player's zoom (worldzoom.ts), so a map's edge still stops the camera when zoomed in
    const halfViewportWidth = viewWidth() / 2;
    const halfViewportHeight = viewHeight() / 2;

    cameraX = Math.max(halfViewportWidth, Math.min(mapWidth - halfViewportWidth, cameraX));
    cameraY = cameraHeight(cameraY, mapHeight, halfViewportHeight * 2, coveredBottom() / userZoom(), window.mapData.interior === true);

    smoothMapX = cameraX;
    smoothMapY = cameraY;

    updateNpcSounds(targetX, targetY); // (heard from the player, not the camera: a map's edge stops the camera)
    if (weatherType) {
      updateWeatherCanvas(cameraX, cameraY, targetX, targetY);
      drawWeather();
    }
  }
}

function drawSoundRanges(context: CanvasRenderingContext2D) {
  const viewHalfW = viewWidth() / 2, viewHalfH = viewHeight() / 2;
  for (const npc of cache.npcs as any[]) {
    if (npc?.sound_npc !== true || !npc.position) continue;
    const x = npc.position.x, y = npc.position.y, radius = Math.max(0, Number(npc.sound_radius) || 0);
    if (Math.abs(x - cameraX) > viewHalfW + radius + 32 || Math.abs(y - cameraY) > viewHalfH + radius + 32) continue;
    const dim = npc.hidden ? 0.5 : 1;
    if (radius > 0) {
      const fade = context.createRadialGradient(x, y, 0, x, y, radius);
      fade.addColorStop(0, `rgba(168, 85, 247, ${0.38 * dim})`);
      fade.addColorStop(0.6, `rgba(168, 85, 247, ${0.16 * dim})`);
      fade.addColorStop(1, "rgba(168, 85, 247, 0)");
      context.fillStyle = fade;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = `rgba(192, 132, 252, ${0.55 * dim})`;
      context.lineWidth = 1.5;
      context.setLineDash([6, 6]);
      context.stroke();
      context.setLineDash([]);
      const center = soundCenterRadius(radius);
      context.fillStyle = `rgba(59, 130, 246, ${0.3 * dim})`;
      context.strokeStyle = `rgba(96, 165, 250, ${0.9 * dim})`;
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(x, y, center, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    }
    context.fillStyle = `rgba(192, 132, 252, ${dim})`;
    context.strokeStyle = "rgba(20, 0, 40, 0.9)";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x, y, 6, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.font = "bold 13px monospace";
    context.textAlign = "center";
    context.shadowColor = "rgba(0, 0, 0, 0.8)";
    context.shadowBlur = 4;
    context.fillText(npc.id === null || npc.id === undefined ? "new" : `#${npc.id}`, x, y - 12);
    context.shadowColor = "transparent";
  }
}

// Pan the free-pan editor camera by a world-space delta.
export function panEditorCamera(dx: number, dy: number) {
  if (!window.mapData) return;
  const tw = window.mapData.tilewidth;
  const th = window.mapData.tileheight;
  const mapW = window.mapData.width * tw;
  const mapH = window.mapData.height * th;
  const pad = Math.max(window.innerWidth, window.innerHeight);

  editorCameraX += dx;
  editorCameraY += dy;
  // Clamp so camera cannot pan into negative-tile territory (left/up expansion disabled)
  const minX = window.innerWidth / 2;
  const minY = window.innerHeight / 2;
  const maxX = mapW + pad;
  const maxY = mapH + pad;
  if (editorCameraX < minX) editorCameraX = minX;
  if (editorCameraY < minY) editorCameraY = minY;
  if (editorCameraX > maxX) editorCameraX = maxX;
  if (editorCameraY > maxY) editorCameraY = maxY;
  editorCameraInitialized = true;
}

function getVisibleChunks(): Array<{x: number, y: number}> {
  return chunksAround(cameraX, cameraY);
}

// The chunks a view centred at (x, y) shows, with one chunk (or `round` of them) round them.
function chunksAround(x: number, y: number, round = 1): Array<{x: number, y: number}> {
  if (!window.mapData) return [];

  const chunkPixelSize = window.mapData.chunkSize * window.mapData.tilewidth;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;

  const cameraLeft = x - viewportWidth / 2;
  const cameraTop = y - viewportHeight / 2;
  const cameraRight = x + viewportWidth / 2;
  const cameraBottom = y + viewportHeight / 2;

  const padding = chunkPixelSize * round;

  const minCX = window.mapData.minChunkX ?? 0;
  const minCY = window.mapData.minChunkY ?? 0;
  const startChunkX = Math.max(minCX, Math.floor((cameraLeft - padding) / chunkPixelSize));
  const startChunkY = Math.max(minCY, Math.floor((cameraTop - padding) / chunkPixelSize));
  const endChunkX = Math.min(window.mapData.chunksX - 1, Math.floor((cameraRight + padding) / chunkPixelSize));
  const endChunkY = Math.min(window.mapData.chunksY - 1, Math.floor((cameraBottom + padding) / chunkPixelSize));

  const visible: Array<{x: number, y: number}> = [];
  for (let cy = startChunkY; cy <= endChunkY; cy++) {
    for (let cx = startChunkX; cx <= endChunkX; cx++) {
      visible.push({ x: cx, y: cy });
    }
  }
  return visible;
}

let frameVisibleChunksCache: Array<{x: number, y: number}> | null = null;
let frameVisibleChunksFrameId = -1;
let globalFrameId = 0;

function getVisibleChunksCached(): Array<{x: number, y: number}> {
  if (frameVisibleChunksCache && frameVisibleChunksFrameId === globalFrameId) {
    return frameVisibleChunksCache;
  }
  frameVisibleChunksCache = getVisibleChunks();
  frameVisibleChunksFrameId = globalFrameId;
  return frameVisibleChunksCache;
}

async function loadVisibleChunks() {
  if (!window.mapData) return;

  const visibleChunks = getVisibleChunksCached();
  const visibleKeys = new Set(visibleChunks.map(c => `${c.x}-${c.y}`));

  const unloadDistance = window.mapData.chunkSize * window.mapData.tilewidth * 2;
  const chunkPixelSize = window.mapData.chunkSize * window.mapData.tilewidth;

  const chunksToUnload: string[] = [];

  const editorActiveForUnload = (window as any).tileEditor?.isActive;
  if (!editorActiveForUnload) for (const chunkKey of loadedChunksSet) {
    if (!visibleKeys.has(chunkKey) && !landingKeys.has(chunkKey) && !warpKeys.has(chunkKey)) {

      const chunkData = window.mapData.loadedChunks.get(chunkKey);
      if (chunkData) {
        const chunkCenterX = (chunkData.chunkX + 0.5) * chunkPixelSize;
        const chunkCenterY = (chunkData.chunkY + 0.5) * chunkPixelSize;
        const distance = Math.hypot(chunkCenterX - cameraX, chunkCenterY - cameraY);

        if (distance > unloadDistance) {
          chunksToUnload.push(chunkKey);
        }
      }
    }
  }

  // The map renderer frees a chunk's GPU texture once it leaves loadedChunks.
  for (const chunkKey of chunksToUnload) {
    window.mapData.loadedChunks.delete(chunkKey);
    loadedChunksSet.delete(chunkKey);
    chunkLoadTimes.delete(chunkKey);

    const preloadCache = (window as any).__preloadedMaps?.[window.mapData.name]?.loadedChunks;
    if (preloadCache) {
      preloadCache.delete(chunkKey);
    }
  }

  requestChunks(visibleChunks, cameraX, cameraY);
}

// Asks for those of `chunks` not loaded or asked for yet, the nearest to (x, y) first so they arrive first.
function requestChunks(chunks: Array<{x: number, y: number}>, x: number, y: number): void {
  if (!window.mapData) return;
  const chunkPixelSize = window.mapData.chunkSize * window.mapData.tilewidth;
  const chunksToLoad: Array<{x: number, y: number, key: string}> = [];

  const mapData = window.mapData;
  const generation = chunkTrackingGeneration;
  for (const chunk of chunks) {
    const chunkKey = `${chunk.x}-${chunk.y}`;

    // Counted as loaded only while the map holds it: a key whose chunk has gone (taken out without the tracking) is
    // asked for again, never left a hole.
    if (loadedChunksSet.has(chunkKey) && !mapData.loadedChunks.has(chunkKey)) loadedChunksSet.delete(chunkKey);
    if (!loadedChunksSet.has(chunkKey) && !pendingChunks.has(chunkKey)) {
      chunksToLoad.push({ x: chunk.x, y: chunk.y, key: chunkKey });
      pendingChunks.add(chunkKey);
    }
  }

  if (chunksToLoad.length > 0) {
    const distanceToCamera = (c: { x: number; y: number }) =>
      Math.hypot((c.x + 0.5) * chunkPixelSize - x, (c.y + 0.5) * chunkPixelSize - y);
    chunksToLoad.sort((a, b) => distanceToCamera(a) - distanceToCamera(b));

    const loadPromises = chunksToLoad.map(chunk =>
      mapData.requestChunk(chunk.x, chunk.y)
        .then((chunkData: any) => {
          // An answer for the map before a map change: the chunk is in that map, not this one.
          if (generation !== chunkTrackingGeneration || window.mapData !== mapData) return;
          if (chunkData) {
            loadedChunksSet.add(chunk.key);
            noChunk.delete(chunk.key);
          } else {
            noChunk.add(chunk.key);
          }
        })
        .catch((error: any) => {
        })
        .finally(() => {
          // A request from before a map change no longer holds a place among this map's requests.
          if (generation === chunkTrackingGeneration) pendingChunks.delete(chunk.key);
        })
    );

    Promise.all(loadPromises).catch(() => {});
  }
}

// The ground round where the local player lands from a portal on this map, far off: asked for while they wait in the
// portal they went into, kept while they wait, and shown at once (not faded in) when it is all there, as they walk out.
const landingKeys = new Set<string>();
function prepareLanding(now: number): void {
  const land = transit.landingSpot();
  landingKeys.clear();
  if (!land || !window.mapData) return;
  const chunks = chunksAround(land.x, land.y).filter((c) => !noChunk.has(`${c.x}-${c.y}`));
  for (const c of chunks) landingKeys.add(`${c.x}-${c.y}`);
  requestChunks(chunks, land.x, land.y);
  for (const key of landingKeys) if (!loadedChunksSet.has(key)) return;
  for (const key of landingKeys) chunkLoadTimes.set(key, -Infinity);
  landingKeys.clear();
  transit.landed(now);
}

// The ground round where an admin's click warp lands (clickwarp.ts), kept from being let go until the view is there.
const warpKeys = new Set<string>();
const WARP_KEPT_MS = 3000;
let warpTurn = 0;

/** Loads the ground a view at (x, y) shows, to be there whole at once (not faded in), and resolves once it is in, or after
 *  `ms`. False: a newer warp was asked for, or the map changed, and this one is off. */
export async function bringGround(x: number, y: number, ms: number): Promise<boolean> {
  const map = window.mapData, turn = ++warpTurn;
  if (!map) return true;
  // (where the camera stops at the map's edges)
  const within = (at: number, half: number, size: number) => (size < half * 2 ? size / 2 : Math.max(half, Math.min(size - half, at)));
  const cx = within(x, viewWidth() / 2, map.width * map.tilewidth), cy = within(y, viewHeight() / 2, map.height * map.tileheight);
  const round = chunksAround(cx, cy).filter((c) => !noChunk.has(`${c.x}-${c.y}`));
  const seen = chunksAround(cx, cy, 0).map((c) => `${c.x}-${c.y}`);
  warpKeys.clear();
  for (const c of round) {
    const key = `${c.x}-${c.y}`;
    warpKeys.add(key);
    if (!map.loadedChunks.has(key)) chunkLoadTimes.set(key, -Infinity);
  }
  requestChunks(round, cx, cy);
  const start = performance.now();
  while (performance.now() - start < ms && !seen.every((key) => map.loadedChunks.has(key) || noChunk.has(key))) {
    await new Promise((resolve) => setTimeout(resolve, 16));
    if (turn !== warpTurn || window.mapData !== map) return false;
  }
  setTimeout(() => { if (turn === warpTurn) warpKeys.clear(); }, WARP_KEPT_MS);
  return true;
}

let chunkLoadThrottle = 0;

/** World pixels round the view in which the editor's objects are still drawn: their labels stick out past them. */
const OBJECT_VIEW_MARGIN = 320;
type WorldRect = { left: number; top: number; right: number; bottom: number };

/** The world in view, for the world drawn at (offsetX, offsetY) under the world zoom about the screen's centre. */
function objectViewRect(offsetX: number, offsetY: number): WorldRect {
  const z = worldZoom() || 1;
  const w = window.innerWidth, h = window.innerHeight;
  const halfW = w / (2 * z), halfH = h / (2 * z);
  return {
    left: w / 2 - halfW - offsetX - OBJECT_VIEW_MARGIN,
    right: w / 2 + halfW - offsetX + OBJECT_VIEW_MARGIN,
    top: h / 2 - halfH - offsetY - OBJECT_VIEW_MARGIN,
    bottom: h / 2 + halfH - offsetY + OBJECT_VIEW_MARGIN,
  };
}

/** Whether an editor object is drawn this frame: the selected one always (its delete button is kept where it is
 *  drawn), any other only when its layer is shown and it is near the view. Each was drawn every frame, the whole map's
 *  worth (a thousand warps on a large map), with its label measured. One not drawn has no label to click. */
function drawsObject(view: WorldRect, tileEditor: any, type: string, name: string, visible: boolean, selected: boolean,
  x: number, y: number, width: number, height: number): boolean {
  if (selected) return true;
  if (visible && x + width >= view.left && x <= view.right && y + height >= view.top && y <= view.bottom) return true;
  tileEditor?.clearLabelCoords?.(type, name);
  return false;
}

function renderGraveyardsAndWarps(renderCtx: CanvasRenderingContext2D, offsetX: number, offsetY: number) {
  if (!window.mapData) return;

  const tilesize = 32;
  const tileEditor = (window as any).tileEditor;
  const view = objectViewRect(offsetX, offsetY);

  // Render graveyards as tombstones
  if (window.mapData.graveyards) {
    // Check if Graveyards are visible in the Objects panel
    const graveyardsVisible = !tileEditor || tileEditor.isObjectLayerVisible('Graveyards');

    Object.entries(window.mapData.graveyards).forEach(([name, data]: [string, any]) => {
      const x = data.position?.x || 0;
      const y = data.position?.y || 0;
      const isSelected = isEditorSelected(tileEditor, 'Graveyards', name);
      if (!drawsObject(view, tileEditor, 'Graveyards', name, graveyardsVisible, isSelected, x - 25, y - 25, 50, 50)) return;

      // Draw selection highlight first (behind everything)
      if (isSelected) {
        renderCtx.fillStyle = 'rgba(100, 200, 255, 0.3)';
        renderCtx.beginPath();
        renderCtx.arc(x, y, 25, 0, Math.PI * 2);
        renderCtx.fill();
      }

      // Apply opacity based on visibility toggle
      const opacity = graveyardsVisible ? 1.0 : 0;

      const width = 16;
      const height = 22;
      const cornerRadius = 2;

      // Set opacity based on layer visibility
      const prevAlpha = renderCtx.globalAlpha;
      renderCtx.globalAlpha = opacity;

      // Draw tombstone shadow
      renderCtx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      renderCtx.fillRect(x - width / 2 + 1, y - height / 2 + 1, width, height);

      // Draw main tombstone body (dark gray or highlighted)
      renderCtx.fillStyle = isSelected ? 'rgba(100, 100, 150, 0.9)' : 'rgba(60, 60, 70, 0.9)';
      renderCtx.strokeStyle = isSelected ? 'rgba(150, 150, 200, 1)' : 'rgba(80, 80, 90, 1)';
      renderCtx.lineWidth = isSelected ? 2.5 : 1.5;

      // Rounded rectangle for tombstone
      renderCtx.beginPath();
      renderCtx.moveTo(x - width / 2 + cornerRadius, y - height / 2);
      renderCtx.lineTo(x + width / 2 - cornerRadius, y - height / 2);
      renderCtx.quadraticCurveTo(x + width / 2, y - height / 2, x + width / 2, y - height / 2 + cornerRadius);
      renderCtx.lineTo(x + width / 2, y + height / 2 - 2);
      renderCtx.quadraticCurveTo(x + width / 2, y + height / 2, x + width / 2 - cornerRadius, y + height / 2);
      renderCtx.lineTo(x - width / 2 + cornerRadius, y + height / 2);
      renderCtx.quadraticCurveTo(x - width / 2, y + height / 2, x - width / 2, y + height / 2 - 2);
      renderCtx.lineTo(x - width / 2, y - height / 2 + cornerRadius);
      renderCtx.quadraticCurveTo(x - width / 2, y - height / 2, x - width / 2 + cornerRadius, y - height / 2);
      renderCtx.fill();
      renderCtx.stroke();

      // Draw lighter edge/highlight
      renderCtx.strokeStyle = 'rgba(120, 120, 130, 0.6)';
      renderCtx.lineWidth = 1;
      renderCtx.beginPath();
      renderCtx.moveTo(x - width / 2 + 2, y - height / 2 + 2);
      renderCtx.lineTo(x - width / 2 + 2, y + height / 2 - 2);
      renderCtx.stroke();

      // Draw cross on tombstone (centered)
      renderCtx.strokeStyle = 'rgba(200, 180, 140, 0.9)';
      renderCtx.lineWidth = 1.5;
      renderCtx.lineCap = 'round';

      // Vertical line of cross
      renderCtx.beginPath();
      renderCtx.moveTo(x, y - 4);
      renderCtx.lineTo(x, y + 2);
      renderCtx.stroke();

      // Horizontal line of cross
      renderCtx.beginPath();
      renderCtx.moveTo(x - 2.5, y - 1);
      renderCtx.lineTo(x + 2.5, y - 1);
      renderCtx.stroke();

      // Draw name label above tombstone with background
      renderCtx.save();
      renderCtx.font = 'bold 13px monospace';
      renderCtx.textAlign = 'center';
      renderCtx.textBaseline = 'middle';

      const textMetrics = renderCtx.measureText(name);
      const textWidth = textMetrics.width;
      const textHeight = 16;
      const labelX = x;
      const labelY = y - height / 2 - 12;

      // Draw background
      renderCtx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      renderCtx.fillRect(labelX - textWidth / 2 - 4, labelY - textHeight / 2 - 2, textWidth + 8, textHeight + 4);

      // Draw text
      renderCtx.fillStyle = 'rgba(150, 220, 255, 1)';
      renderCtx.fillText(name, labelX, labelY);

      // Store label coordinates for click detection (convert world to screen coords)
      if (tileEditor) {
        const screenX = labelX + offsetX;
        const screenY = labelY + offsetY;
        tileEditor.setLabelCoords(name, 'Graveyards', screenX - textWidth / 2 - 4, screenY - textHeight / 2 - 2, textWidth + 8, textHeight + 4);
      }

      // Draw delete button at bottom right when selected
      if (isSelected) {
        const buttonSize = 16;
        const buttonX = x + width / 2 + 8;
        const buttonY = y + height / 2 + 8;

        renderCtx.fillStyle = 'rgba(255, 100, 100, 0.9)';
        renderCtx.fillRect(buttonX, buttonY, buttonSize, buttonSize);

        renderCtx.strokeStyle = 'rgba(200, 50, 50, 1)';
        renderCtx.lineWidth = 1.5;
        renderCtx.strokeRect(buttonX, buttonY, buttonSize, buttonSize);

        renderCtx.strokeStyle = 'rgba(255, 255, 255, 1)';
        renderCtx.lineWidth = 1.5;
        renderCtx.beginPath();
        renderCtx.moveTo(buttonX + 3, buttonY + 3);
        renderCtx.lineTo(buttonX + buttonSize - 3, buttonY + buttonSize - 3);
        renderCtx.moveTo(buttonX + buttonSize - 3, buttonY + 3);
        renderCtx.lineTo(buttonX + 3, buttonY + buttonSize - 3);
        renderCtx.stroke();

        // Store button coordinates for click detection
        if (tileEditor) {
          tileEditor.setDeleteButtonCoords('Graveyards', name, buttonX, buttonY, buttonSize);
        }
      }

      renderCtx.restore();
      // Restore opacity
      renderCtx.globalAlpha = prevAlpha;
    });
  }

  // Render warps as blue outlines
  if (window.mapData.warps) {
    // Check if Warps are visible in the Objects panel
    const warpsVisible = !tileEditor || tileEditor.isObjectLayerVisible('Warps');

    Object.entries(window.mapData.warps).forEach(([name, data]: [string, any]) => {
      const x = data.position?.x || 0;
      const y = data.position?.y || 0;
      const width = data.size?.width || tilesize;
      const height = data.size?.height || tilesize;
      const isSelected = isEditorSelected(tileEditor, 'Warps', name);
      if (!drawsObject(view, tileEditor, 'Warps', name, warpsVisible, isSelected, x, y, width, height)) return;

      // Draw selection highlight first (behind everything)
      if (isSelected) {
        renderCtx.fillStyle = 'rgba(100, 200, 255, 0.2)';
        renderCtx.fillRect(x - 5, y - 5, width + 10, height + 10);
      }

      // Apply opacity based on visibility toggle
      const opacity = warpsVisible ? 1.0 : 0;

      // Set opacity for rendering
      const prevAlpha = renderCtx.globalAlpha;
      renderCtx.globalAlpha = opacity;

      // Draw blue outline rectangle (position is top-left corner)
      renderCtx.strokeStyle = isSelected ? 'rgba(150, 220, 255, 1)' : 'rgba(0, 150, 255, 0.8)';
      renderCtx.lineWidth = isSelected ? 3 : 2;
      renderCtx.strokeRect(x, y, width, height);

      // Draw corner markers (dark blue)
      renderCtx.fillStyle = 'rgba(50, 100, 200, 1)';
      const markerSize = isSelected ? 6 : 4;
      const corners = [
        [x, y],
        [x + width, y],
        [x, y + height],
        [x + width, y + height]
      ];
      corners.forEach(([cx, cy]) => {
        renderCtx.fillRect(cx - markerSize / 2, cy - markerSize / 2, markerSize, markerSize);
      });

      // Draw edge midpoint markers only when selected
      if (isSelected) {
        const edgeMarkerSize = 5;

        // Top edge midpoint (green)
        renderCtx.fillStyle = 'rgba(100, 255, 100, 1)';
        renderCtx.fillRect(x + width / 2 - edgeMarkerSize / 2, y - edgeMarkerSize / 2, edgeMarkerSize, edgeMarkerSize);

        // Bottom edge midpoint (green)
        renderCtx.fillStyle = 'rgba(100, 255, 100, 1)';
        renderCtx.fillRect(x + width / 2 - edgeMarkerSize / 2, y + height - edgeMarkerSize / 2, edgeMarkerSize, edgeMarkerSize);

        // Left edge midpoint (red)
        renderCtx.fillStyle = 'rgba(255, 100, 100, 1)';
        renderCtx.fillRect(x - edgeMarkerSize / 2, y + height / 2 - edgeMarkerSize / 2, edgeMarkerSize, edgeMarkerSize);

        // Right edge midpoint (red)
        renderCtx.fillStyle = 'rgba(255, 100, 100, 1)';
        renderCtx.fillRect(x + width - edgeMarkerSize / 2, y + height / 2 - edgeMarkerSize / 2, edgeMarkerSize, edgeMarkerSize);
      }

      // Draw name label above the warp with background
      renderCtx.save();
      renderCtx.font = 'bold 13px monospace';
      renderCtx.textAlign = 'center';
      renderCtx.textBaseline = 'middle';

      const textMetrics = renderCtx.measureText(name);
      const textWidth = textMetrics.width;
      const textHeight = 16;
      const labelX = x + width / 2;
      const labelY = y - 12;

      // Draw background
      renderCtx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      renderCtx.fillRect(labelX - textWidth / 2 - 4, labelY - textHeight / 2 - 2, textWidth + 8, textHeight + 4);

      // Draw text
      renderCtx.fillStyle = 'rgba(100, 200, 255, 1)';
      renderCtx.fillText(name, labelX, labelY);

      // Store label coordinates for click detection (convert world to screen coords)
      if (tileEditor) {
        const screenX = labelX + offsetX;
        const screenY = labelY + offsetY;
        tileEditor.setLabelCoords(name, 'Warps', screenX - textWidth / 2 - 4, screenY - textHeight / 2 - 2, textWidth + 8, textHeight + 4);
      }

      // Draw delete button at bottom right when selected
      if (isSelected) {
        const buttonSize = 16;
        const buttonX = x + width + 4;
        const buttonY = y + height + 4;

        renderCtx.fillStyle = 'rgba(255, 100, 100, 0.9)';
        renderCtx.fillRect(buttonX, buttonY, buttonSize, buttonSize);

        renderCtx.strokeStyle = 'rgba(200, 50, 50, 1)';
        renderCtx.lineWidth = 1.5;
        renderCtx.strokeRect(buttonX, buttonY, buttonSize, buttonSize);

        renderCtx.strokeStyle = 'rgba(255, 255, 255, 1)';
        renderCtx.lineWidth = 1.5;
        renderCtx.beginPath();
        renderCtx.moveTo(buttonX + 3, buttonY + 3);
        renderCtx.lineTo(buttonX + buttonSize - 3, buttonY + buttonSize - 3);
        renderCtx.moveTo(buttonX + buttonSize - 3, buttonY + 3);
        renderCtx.lineTo(buttonX + 3, buttonY + buttonSize - 3);
        renderCtx.stroke();

        // Store button coordinates for click detection
        if (tileEditor) {
          tileEditor.setDeleteButtonCoords('Warps', name, buttonX, buttonY, buttonSize);
        }
      }

      renderCtx.restore();
      // Restore opacity
      renderCtx.globalAlpha = prevAlpha;
    });
  }

  renderDungeonPortals(renderCtx, offsetX, offsetY, tileEditor, view);
  renderMapChests(renderCtx, offsetX, offsetY, tileEditor, view);
}

function drawObjectLabel(renderCtx: CanvasRenderingContext2D, tileEditor: any, type: string, name: string, labelX: number, labelY: number, offsetX: number, offsetY: number, color: string) {
  renderCtx.font = 'bold 13px monospace';
  renderCtx.textAlign = 'center';
  renderCtx.textBaseline = 'middle';
  const textWidth = renderCtx.measureText(name).width;
  const textHeight = 16;
  renderCtx.fillStyle = 'rgba(0, 0, 0, 0.7)';
  renderCtx.fillRect(labelX - textWidth / 2 - 4, labelY - textHeight / 2 - 2, textWidth + 8, textHeight + 4);
  renderCtx.fillStyle = color;
  renderCtx.fillText(name, labelX, labelY);
  if (tileEditor) {
    tileEditor.setLabelCoords(name, type, labelX + offsetX - textWidth / 2 - 4, labelY + offsetY - textHeight / 2 - 2, textWidth + 8, textHeight + 4);
  }
}

function drawObjectDeleteButton(renderCtx: CanvasRenderingContext2D, tileEditor: any, type: string, name: string, buttonX: number, buttonY: number) {
  const buttonSize = 16;
  renderCtx.fillStyle = 'rgba(255, 100, 100, 0.9)';
  renderCtx.fillRect(buttonX, buttonY, buttonSize, buttonSize);
  renderCtx.strokeStyle = 'rgba(200, 50, 50, 1)';
  renderCtx.lineWidth = 1.5;
  renderCtx.strokeRect(buttonX, buttonY, buttonSize, buttonSize);
  renderCtx.strokeStyle = 'rgba(255, 255, 255, 1)';
  renderCtx.beginPath();
  renderCtx.moveTo(buttonX + 3, buttonY + 3);
  renderCtx.lineTo(buttonX + buttonSize - 3, buttonY + buttonSize - 3);
  renderCtx.moveTo(buttonX + buttonSize - 3, buttonY + 3);
  renderCtx.lineTo(buttonX + 3, buttonY + buttonSize - 3);
  renderCtx.stroke();
  if (tileEditor) tileEditor.setDeleteButtonCoords(type, name, buttonX, buttonY, buttonSize);
}

/** Every set tile of the layers `matches` names (lower case) in the chunks in view, filled and outlined: all in one path,
 *  filled once and stroked once. A fillRect and strokeRect per tile was thousands of draw calls a frame. */
function drawMarkedTiles(dbg: CanvasRenderingContext2D, matches: (lowerName: string) => boolean, fill: string, stroke: string): void {
  const map = window.mapData;
  if (!map) return;
  const tw = map.tilewidth, th = map.tileheight;
  const chunkPixelSize = map.chunkSize * map.tilewidth;
  let any = false;
  dbg.beginPath();
  for (const chunk of getVisibleChunksCached()) {
    const chunkData = map.loadedChunks.get(`${chunk.x}-${chunk.y}`);
    if (!chunkData) continue;
    const layer = chunkData.layers.find((l: any) => l.name && matches(l.name.toLowerCase()));
    if (!layer) continue;
    const chunkWorldX = chunk.x * chunkPixelSize;
    const chunkWorldY = chunk.y * chunkPixelSize;
    for (let y = 0; y < chunkData.height; y++) {
      for (let x = 0; x < chunkData.width; x++) {
        if (layer.data[y * chunkData.width + x] === 0) continue;
        dbg.rect(chunkWorldX + x * tw, chunkWorldY + y * th, tw, th);
        any = true;
      }
    }
  }
  if (!any) return;
  dbg.fillStyle = fill;
  dbg.strokeStyle = stroke;
  dbg.lineWidth = 1;
  dbg.fill();
  dbg.stroke();
}

function isEditorSelected(tileEditor: any, type: string, name: string): boolean {
  return !!tileEditor && tileEditor.getSelectedObject?.() === type && tileEditor.getSelectedObjectName?.() === name;
}

// Dungeon portals: rectangles like warps, in purple
function renderDungeonPortals(renderCtx: CanvasRenderingContext2D, offsetX: number, offsetY: number, tileEditor: any, view: WorldRect) {
  const portals = window.mapData?.dungeonPortals;
  if (!portals || typeof portals !== 'object') return;
  const visible = !tileEditor || tileEditor.isObjectLayerVisible('DungeonPortals');
  Object.entries(portals).forEach(([key, data]: [string, any]) => {
    const name = Array.isArray(portals) ? String(data?.name ?? key) : key;
    const x = data?.position?.x || 0;
    const y = data?.position?.y || 0;
    const width = data?.size?.width || 32;
    const height = data?.size?.height || 32;
    const isSelected = isEditorSelected(tileEditor, 'DungeonPortals', name);
    if (!drawsObject(view, tileEditor, 'DungeonPortals', name, visible, isSelected, x, y, width, height)) return;
    const prevAlpha = renderCtx.globalAlpha;
    renderCtx.save();
    if (isSelected) {
      renderCtx.fillStyle = 'rgba(190, 130, 255, 0.2)';
      renderCtx.fillRect(x - 5, y - 5, width + 10, height + 10);
    }
    renderCtx.globalAlpha = visible ? 1.0 : 0;
    renderCtx.strokeStyle = isSelected ? 'rgba(220, 180, 255, 1)' : 'rgba(170, 90, 255, 0.8)';
    renderCtx.lineWidth = isSelected ? 3 : 2;
    renderCtx.strokeRect(x, y, width, height);
    renderCtx.fillStyle = 'rgba(110, 50, 180, 1)';
    const markerSize = isSelected ? 6 : 4;
    [[x, y], [x + width, y], [x, y + height], [x + width, y + height]].forEach(([cx, cy]) => {
      renderCtx.fillRect(cx - markerSize / 2, cy - markerSize / 2, markerSize, markerSize);
    });
    if (isSelected) {
      const edge = 5;
      renderCtx.fillStyle = 'rgba(100, 255, 100, 1)';
      renderCtx.fillRect(x + width / 2 - edge / 2, y - edge / 2, edge, edge);
      renderCtx.fillRect(x + width / 2 - edge / 2, y + height - edge / 2, edge, edge);
      renderCtx.fillStyle = 'rgba(255, 100, 100, 1)';
      renderCtx.fillRect(x - edge / 2, y + height / 2 - edge / 2, edge, edge);
      renderCtx.fillRect(x + width - edge / 2, y + height / 2 - edge / 2, edge, edge);
    }
    drawObjectLabel(renderCtx, tileEditor, 'DungeonPortals', name, x + width / 2, y - 12, offsetX, offsetY, 'rgba(210, 170, 255, 1)');
    if (isSelected) drawObjectDeleteButton(renderCtx, tileEditor, 'DungeonPortals', name, x + width + 4, y + height + 4);
    renderCtx.restore();
    renderCtx.globalAlpha = prevAlpha;
  });
}

// Placed chests: a small chest drawn centred on its position, like a graveyard
function renderMapChests(renderCtx: CanvasRenderingContext2D, offsetX: number, offsetY: number, tileEditor: any, view: WorldRect) {
  const chests = window.mapData?.chests;
  if (!chests || typeof chests !== 'object') return;
  const visible = !tileEditor || tileEditor.isObjectLayerVisible('Chests');
  const width = 18;
  const height = 14;
  Object.entries(chests).forEach(([key, data]: [string, any]) => {
    const name = Array.isArray(chests) ? String(data?.name ?? key) : key;
    const x = data?.position?.x || 0;
    const y = data?.position?.y || 0;
    const isSelected = isEditorSelected(tileEditor, 'Chests', name);
    if (!drawsObject(view, tileEditor, 'Chests', name, visible, isSelected, x - width / 2, y - height / 2, width, height)) return;
    const prevAlpha = renderCtx.globalAlpha;
    renderCtx.save();
    if (isSelected) {
      renderCtx.fillStyle = 'rgba(100, 200, 255, 0.3)';
      renderCtx.beginPath();
      renderCtx.arc(x, y, 25, 0, Math.PI * 2);
      renderCtx.fill();
    }
    renderCtx.globalAlpha = visible ? 1.0 : 0;
    renderCtx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    renderCtx.fillRect(x - width / 2 + 1, y - height / 2 + 1, width, height);
    renderCtx.fillStyle = isSelected ? 'rgba(160, 110, 60, 0.95)' : 'rgba(120, 75, 35, 0.95)';
    renderCtx.strokeStyle = isSelected ? 'rgba(230, 200, 120, 1)' : 'rgba(70, 40, 15, 1)';
    renderCtx.lineWidth = isSelected ? 2.5 : 1.5;
    renderCtx.fillRect(x - width / 2, y - height / 2, width, height);
    renderCtx.strokeRect(x - width / 2, y - height / 2, width, height);
    renderCtx.strokeStyle = 'rgba(70, 40, 15, 1)';
    renderCtx.lineWidth = 1;
    renderCtx.beginPath();
    renderCtx.moveTo(x - width / 2, y - 2);
    renderCtx.lineTo(x + width / 2, y - 2);
    renderCtx.stroke();
    renderCtx.fillStyle = 'rgba(230, 190, 80, 1)';
    renderCtx.fillRect(x - 2, y - 4, 4, 5);
    drawObjectLabel(renderCtx, tileEditor, 'Chests', name, x, y - height / 2 - 12, offsetX, offsetY, 'rgba(240, 210, 140, 1)');
    if (isSelected) drawObjectDeleteButton(renderCtx, tileEditor, 'Chests', name, x + width / 2 + 8, y + height / 2 + 8);
    renderCtx.restore();
    renderCtx.globalAlpha = prevAlpha;
  });
}

function recordChunkLoadTime(chunkKey: string) {
  if (!chunkLoadTimes.has(chunkKey)) {
    chunkLoadTimes.set(chunkKey, performance.now() / 1000);
  }
}

function renderInfiniteZone() {
  if (!ctx || !window.mapData) return;

  const tw = window.mapData.tilewidth;
  const th = window.mapData.tileheight;
  const mapWidth = window.mapData.width * tw;
  const mapHeight = window.mapData.height * th;

  let mapCenterOffsetX = 0;
  let mapCenterOffsetY = 0;
  if (mapWidth < window.innerWidth) mapCenterOffsetX = (window.innerWidth - mapWidth) / 2;
  if (mapHeight < window.innerHeight) mapCenterOffsetY = (window.innerHeight - mapHeight) / 2;

  const offsetX = Math.round(window.innerWidth / 2 - smoothMapX + mapCenterOffsetX);
  const offsetY = Math.round(window.innerHeight / 2 - smoothMapY + mapCenterOffsetY);

  const vw = window.innerWidth;
  const vh = window.innerHeight;

  ctx.save();

  ctx.beginPath();
  ctx.rect(0, 0, vw, vh);
  const izMinTileX = Math.max(0, window.mapData.minTileX ?? 0);
  const izMinTileY = Math.max(0, window.mapData.minTileY ?? 0);
  ctx.rect(offsetX + izMinTileX * tw, offsetY + izMinTileY * th, mapWidth - izMinTileX * tw, mapHeight - izMinTileY * th);
  ctx.clip('evenodd');

  // The canvas is already cleared to black; draw a faint tile grid over it.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();

  const worldLeft = -offsetX;
  const worldTop = -offsetY;
  const startCol = Math.floor(worldLeft / tw);
  const endCol = Math.ceil((worldLeft + vw) / tw);
  const startRow = Math.floor(worldTop / th);
  const endRow = Math.ceil((worldTop + vh) / th);

  for (let c = startCol; c <= endCol; c++) {
    const sx = c * tw + offsetX;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, vh);
  }
  for (let r = startRow; r <= endRow; r++) {
    const sy = r * th + offsetY;
    ctx.moveTo(0, sy);
    ctx.lineTo(vw, sy);
  }
  ctx.stroke();

  ctx.restore();
}

setShadowMaxOffset(SHADOW_MAX_OFFSET);

function spriteOccluder(anim: any, staticImage: HTMLImageElement | null | undefined, cx: number, cy: number,
  scale: number): [number, number, number, number, number] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let frameHeight = 0;
  const add = (width: number, height: number, ox: number, oy: number) => {
    const x = cx - (width * scale) / 2 + ox * scale;
    const y = cy - (height * scale) / 2 + oy * scale;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + width * scale);
    maxY = Math.max(maxY, y + height * scale);
    frameHeight = Math.max(frameHeight, height * scale);
  };
  if (anim?.layers) {
    for (const layer of Object.values(anim.layers) as any[]) {
      if (!layer?.visible || !layer.frames?.length) continue;
      const frame = layer.frames[layer.currentFrame];
      if (frame?.width && frame?.height) add(frame.width, frame.height, frame.offset?.x || 0, frame.offset?.y || 0);
    }
  }
  if (minX === Infinity && staticImage?.naturalWidth) add(staticImage.width, staticImage.height, 0, 0);
  if (minX === Infinity) add(64, 64, 0, 0);
  return [minX, minY, maxX, maxY, cy + frameHeight * FEET_FRACTION];
}

/** And to take in the smoke about it (bodysmoke.ts), which is under what covers the character as well. */
function growBySmoke(box: [number, number, number, number, number], host: object): void {
  const reach = smokeReach(host, performance.now());
  if (!reach) return;
  box[0] = Math.min(box[0], reach[0]);
  box[1] = Math.min(box[1], reach[1]);
  box[2] = Math.max(box[2], reach[2]);
  box[3] = Math.max(box[3], reach[3]);
}

/** A character's occluder box grown to take in its nameplate (left, right and bottom from x, y). */
function growByPlate(box: [number, number, number, number, number], plate: { left: number; right: number; bottom: number } | null | undefined, x: number, y: number): void {
  if (!plate) return;
  box[0] = Math.min(box[0], x - plate.left);
  box[2] = Math.max(box[2], x + plate.right);
  box[3] = Math.max(box[3], y + plate.bottom);
}

/** This frame's boxes: both passes of the map go by the same ones, or a tile at the edge of one is drawn by neither. */
let occludersNow: Array<[number, number, number, number, number]> | null = null;

function collectOccluders(): Array<[number, number, number, number, number]> {
  const margin = 256;
  const halfW = window.innerWidth / 2 + margin;
  const halfH = window.innerHeight / 2 + margin;
  const inView = (x: number, y: number) => Math.abs(x - cameraX) <= halfW && Math.abs(y - cameraY) <= halfH;
  const found: Array<{ box: [number, number, number, number, number]; d: number }> = [];
  const push = (box: [number, number, number, number, number], x: number, y: number) => {
    found.push({ box, d: (x - cameraX) ** 2 + (y - cameraY) ** 2 });
  };

  const players = cache.players instanceof Map ? cache.players.values() : cache.players;
  for (const p of players as Iterable<any>) {
    const x = p.renderPosition?.x ?? p.position?.x;
    const y = p.renderPosition?.y ?? p.position?.y;
    if (x === undefined || y === undefined || !inView(x, y)) continue;
    const box = spriteOccluder(p.layeredAnimation, null, x, y, 1);
    // The nameplate under the feet sorts with the player: covered by whatever covers them.
    growByPlate(box, p.nameplate, x, y);
    growBySmoke(box, p);
    push(box, x, y);
  }
  for (const npc of cache.npcs as any[]) {
    const x = npc.position?.x;
    const y = npc.position?.y;
    if (npc.hidden || x === undefined || y === undefined || !inView(x, y)) continue;
    const box = spriteOccluder(npc.layeredAnimation, npc.staticImage, x, y, 1);
    // Its nameplate under the feet sorts with it, as a player's does: covered by whatever covers it.
    growByPlate(box, npc.nameplate, x, y);
    push(box, x, y);
  }
  for (const c of creatures.values()) {
    // Corpses lie flat on the ground.
    if (c.state === "dead" || !inView(c.renderX, c.renderY)) continue;
    const box = spriteOccluder(c.anim, c.staticImage, c.renderX, c.renderY, c.scale > 0 ? c.scale : 1);
    // Its nameplate under the feet sorts with it too, as a player's does: covered by whatever covers it.
    growByPlate(box, c.nameplate, c.renderX, c.renderY);
    growBySmoke(box, c);
    push(box, c.renderX, c.renderY);
  }

  found.sort((a, b) => a.d - b.d);
  return found.map((f) => f.box);
}

function renderMap(phase: 'below' | 'above' | 'standing' = 'below', targetCtx: CanvasRenderingContext2D | null = ctx) {
  if (!targetCtx || !window.mapData) return;
  if (phase === 'below' || !occludersNow) occludersNow = collectOccluders();
  const occluders = occludersNow;

  // Calculate map size in pixels
  const mapWidth = window.mapData.width * window.mapData.tilewidth;
  const mapHeight = window.mapData.height * window.mapData.tileheight;

  const { x: offsetX, y: offsetY } = worldOffset(smoothMapX, smoothMapY);

  const tileEditor = (window as any).tileEditor;
  const isEditorActive = !!tileEditor?.isActive;

  const clipMinX = (window.mapData.minTileX ?? 0) * window.mapData.tilewidth;
  const clipMinY = (window.mapData.minTileY ?? 0) * window.mapData.tileheight;

  let shadow: { offsetX: number; offsetY: number; alpha: number } | null = null;
  if (getWeatherType() !== "thunderstorm" && getWeatherType() !== "darkness") {
    const params = getShadowParams();
    if (params.alpha >= 0.005) shadow = params;
  }

  const nowSeconds = performance.now() / 1000;
  const wind = tileWaveWind(nowSeconds);
  // The snow settled on this world (snowcover.ts), as the server sent it and the weather has built or melted it since.
  const snow = groundCover(snowCoverOn(weatherType, currentWeatherData, performance.now()));

  renderMapPass({
    phase,
    target: targetCtx,
    offsetX,
    offsetY,
    visibleChunks: getVisibleChunksCached(),
    cuts: window.mapData.layerCuts || [],
    clip: { minX: clipMinX, minY: clipMinY, maxX: mapWidth, maxY: mapHeight },
    shadow,
    chunkAlpha: (chunkKey: string) => {
      // Fade-in based on chunk load time.
      const loadTime = chunkLoadTimes.get(chunkKey);
      if (loadTime === undefined || isEditorActive) return 1;
      return Math.min((nowSeconds - loadTime) / CHUNK_FADE_DURATION, 1);
    },
    isLayerVisible: isEditorActive ? (name: string) => tileEditor.isLayerVisible(name) : null,
    occluders,
    now: performance.now(),
    wind,
    snow,
    shift: worldShift,
    onto: worldContext()?.framebufferOf(phase === 'below' ? "scene" : phase === 'above' ? "over" : "covers"),
  });
}

/** Empties the canvas over the characters for a new frame. `ctx` is the game's, with the world's transform. */
function clearAboveCanvas(ctx: CanvasRenderingContext2D): void {
  if (!aboveCanvas || !aboveCtx) return;
  if (aboveCanvas.width !== canvas.width || aboveCanvas.height !== canvas.height) {
    aboveCanvas.width = canvas.width;
    aboveCanvas.height = canvas.height;
    aboveCanvas.style.width = canvas.style.width;
    aboveCanvas.style.height = canvas.style.height;
  }
  aboveCtx.setTransform(1, 0, 0, 1, 0, 0);
  aboveCtx.clearRect(0, 0, aboveCanvas.width, aboveCanvas.height);
  aboveCtx.setTransform(ctx.getTransform());
  aboveCtx.imageSmoothingEnabled = false;
}

/** How hard waving tiles move: the weather's wind with its gusts, when it blows from somewhere (as weather.ts windSpeed). */
function tileWaveWind(seconds: number): number {
  const direction = String(currentWeatherData?.wind_direction ?? "").trim().toLowerCase();
  const blowing = weatherType && ["left", "right", "up", "down"].includes(direction);
  return waveWind(blowing ? Number(currentWeatherData?.wind_speed) || 0 : 0, windGust(seconds));
}

/** An area that goes with its caster is where they are drawn. */
function moveZone(zone: any): void {
  for (const p of cache.players as any) {
    if (p?.id !== zone.casterId) continue;
    const at = p.renderPosition ?? p.position;
    if (at) Object.assign(zone, { x: at.x, y: at.y });
    return;
  }
}

/** The color of the ground a spell lies on: that of its own particles. */
function zoneColor(zone: any): Color {
  // (the strongest color of them: white and gray say nothing)
  let best: Color | null = null, strongest = 40;
  for (const { color } of zone.particles ?? []) {
    const [r, g, b] = colorOf(String(color ?? "")) ?? [0, 0, 0], strong = Math.max(r, g, b) - Math.min(r, g, b);
    if (strong > strongest) { strongest = strong; best = [r, g, b]; }
  }
  return best ?? (zone.damageType === "heal" ? HEAL : HARM);
}

const smolderColor = (zone: any): Color => (zone.color ??= colorOf(String(zone.smolder.color ?? ""))?.slice(0, 3) ?? HARM);

/** Whether a spell lies on the ground, or is about to. */
function groundIsMarked(): boolean {
  if (cache.groundTargetingSpell || cache.groundAoeCastingPreviews[cachedPlayerId as string]) return true;
  for (const _ in cache.activeGroundAoeZones) return true;
  return anySmoldering();
}

function renderGroundAoeZones(ctx: CanvasRenderingContext2D, now: number) {
  const mouseX = (window as any).mouseWorldX;
  const mouseY = (window as any).mouseWorldY;

  // Render ground targeting cursor
  if (cache.groundTargetingSpell) {
    const spellData = cache.spells[cache.groundTargetingSpell];
    const radius = (spellData && spellData.aoe_radius) || 100;
    const spellRange = (spellData && spellData.range) || 800;

    if (mouseX !== undefined && mouseY !== undefined && radius > 0) {
      const currentPlayer = Array.from(cache.players).find((p: any) => p.id === cachedPlayerId);
      let outOfRange = false;
      if (currentPlayer && spellRange > 0) {
        const px = currentPlayer.position?.x ?? currentPlayer.renderPosition?.x ?? 0;
        const py = currentPlayer.position?.y ?? currentPlayer.renderPosition?.y ?? 0;
        const dist = Math.sqrt((mouseX - px) ** 2 + (mouseY - py) ** 2);
        outOfRange = dist > spellRange;
      }

      drawGlow(ctx, mouseX, mouseY, radius, outOfRange ? FAR : spellData?.damage < 0 ? HEAL : HARM, true);
    }
  }

  // Where one's own cast will land. (the server tells it to nobody else)
  const own = cache.groundAoeCastingPreviews[cachedPlayerId as string];
  if (own?.radius) {
    ctx.save();
    ctx.globalAlpha = 0.6;
    drawGlow(ctx, own.x, own.y, own.radius, own.color ?? HARM, true);
    ctx.restore();
  }

  // The ground spells that lie there
  for (const zoneId in cache.activeGroundAoeZones) {
    const zone = cache.activeGroundAoeZones[zoneId];
    if (!zone || !zone.radius) continue;
    zone.smolder ??= zone.particles?.find(smolders) ?? null;
    // (what is solid is shown by its particles alone)
    if (zone.solid) { if (zone.smolder) smolderAt(zoneId, zone.x, zone.y, zone.radius, zone.solid, smolderColor(zone)); continue; }
    if (zone.follows) moveZone(zone);
    else if (zone.drift) {
      const seconds = Math.min(1, Math.max(0, now - (zone.driftedAt ?? now)) / 1000);
      zone.x += zone.drift.x * seconds;
      zone.y += zone.drift.y * seconds;
    }
    zone.driftedAt = now;

    if (zone.smolder) smolderAt(zoneId, zone.x, zone.y, zone.radius, 0, smolderColor(zone));
    else drawGlow(ctx, zone.x, zone.y, zone.radius, zone.color ??= zoneColor(zone));
  }
}

/** The ground spells lie on, with the particles each gives off. */
function zonesWithParticles(): GroundEffect[] {
  return Object.values(cache.activeGroundAoeZones as Record<string, any>).flatMap((zone) => {
    if (!zone?.radius || !zone.particles?.length) return [];
    zone.place ??= zone.solid ? () => ({ x: (Math.random() - 0.5) * zone.solid, y: ((Math.random() - 0.5) * zone.solid) / 2 }) : placeOn(zone.radius);
    return [{ key: `zone:${zone.id}`, x: zone.x, y: zone.y, covers: Math.PI * zone.radius * zone.radius, place: zone.place, particles: zone.particles, whole: true }];
  });
}

let frameAsked = false;
let animationFrameAt = 0;
/** This long with no animation frame, and the browser has stopped giving them. */
const ANIMATION_FRAMES_GONE_MS = 150;

function askFrame() {
  if (frameAsked) return;
  frameAsked = true;
  requestAnimationFrame((stamp) => {
    frameAsked = false;
    const began = performance.now(), before = lastFrameTime;
    animationFrameAt = performance.now();
    animationLoop(stamp);
    if (lastFrameTime !== before) noteFrame({ now: lastFrameTime, stamp, began, x: cameraX, y: cameraY, pixels: snappedPixels() }, () => `canvas ${canvas.width}x${canvas.height}, refresh ${rafInterval.toFixed(1)} ms, corrected ${selfPrediction.corrections}, snapped ${selfPrediction.snaps}`);
  });
}

/** The ground in view has come from the server. */
function viewLoaded(): boolean {
  const loaded = window.mapData?.loadedChunks;
  return !!loaded && getVisibleChunksCached().every(chunk => loaded.has(`${chunk.x}-${chunk.y}`));
}

/** `stamp`: the browser's time for the frame; none for one the page draws without it. */
function animationLoop(stamp?: number) {
  if (!ctx) return;
  globalFrameId++;

  const fpsTarget = parseFloat(fpsSlider.value);
  const uncapped = fpsTarget >= 240;
  const frameDuration = 1000 / fpsTarget;
  const now = frameTime(stamp, performance.now(), lastRafTime, evenFrames);
  let deltaTime = (now - lastFrameTime) / 1000;

  const maxDeltaTime = (frameDuration * 30) / 1000;
  if (deltaTime > maxDeltaTime) {
    deltaTime = maxDeltaTime;
  }

  // Learn the display's refresh interval from rAF itself.
  const rafDelta = now - lastRafTime;
  lastRafTime = now;
  if (evenFrames?.every) rafInterval = evenFrames.every;
  else if (rafDelta > 2 && rafDelta < 100) rafInterval += (rafDelta - rafInterval) * 0.05;

  if (!uncapped) {
    const stride = Math.max(1, Math.round(frameDuration / rafInterval));
    if (++rafsSinceRender < stride) {
      askFrame();
      return;
    }
  }
  rafsSinceRender = 0;

  lastFrameTime = now;
  countFrame(now);

  const playersArray = Array.from(cache.players instanceof Map ? cache.players.values() : cache.players);
  const currentPlayer = playersArray.find(player => player.id === cachedPlayerId);
  if (!currentPlayer) {
    askFrame();
    return;
  }

  const px = currentPlayer.position?.x ?? currentPlayer.renderPosition?.x ?? 0;
  const py = currentPlayer.position?.y ?? currentPlayer.renderPosition?.y ?? 0;
  const playerMap = currentPlayer.map || currentPlayer.location?.map || "";
  (window as any).updateLootPickup?.(px, py, playerMap);
  (window as any).updateChestInteraction?.(px, py, playerMap);
  (window as any).updateNpcInteraction?.(px, py, playerMap);
  (window as any).updateQuestFrameProximity?.(px, py);
  (window as any).updateVendorProximity?.(px, py);
  (window as any).updateAuctionProximity?.(px, py);
  (window as any).updateMailProximity?.(px, py);
  (window as any).updateCraftProximity?.(px, py);
  (window as any).updateTrainerProximity?.(px, py);
  updateCreatureLootProximity(px, py);
  // footsteps: the sound of the tile under the player's feet, a step at a time while walking
  updateTileSounds(currentPlayer);

  for (const npc of cache.npcs) {
    // One that walks a path is moved along it first (npcwalking.ts).
    stepNpcWalk(npc, now);
    if ((npc as any).layeredAnimation) {
      updateLayeredAnimation((npc as any).layeredAnimation, deltaTime);
    }
    // Gossip chains rotate dialog on player-chat timing.
    tickNpcGossip(npc);
  }

  if (cache.players instanceof Map) {
    animationManager.updateAllPlayers(cache.players, deltaTime, cachedPlayerId);
    cache.players.forEach((player: any) => {
      updateRemotePlayerInterpolation(player, deltaTime);
    });
  } else if (cache.players instanceof Set) {

    const playersMap = new Map<string, any>();
    for (const player of cache.players) {
      if (player && player.id) {
        playersMap.set(player.id, player);
        updateRemotePlayerInterpolation(player, deltaTime);
      }
    }
    animationManager.updateAllPlayers(playersMap, deltaTime, cachedPlayerId);
  }

  if (!cameraInitialized && window.mapData) {
    const initialX = window.mapData.spawnX || currentPlayer.position.x;
    const initialY = window.mapData.spawnY || currentPlayer.position.y;
    cameraX = initialX;
    cameraY = initialY;
    smoothMapX = initialX;
    smoothMapY = initialY;
    cameraInitialized = true;
  }

  if (currentPlayer && getHandoffGap() && !isSelfDead() && document.activeElement !== chatInput && document.activeElement !== friendsListSearch) {
    const walked = currentPlayer.moveSamples;
    const newest = walked?.[walked.length - 1];
    // The keys as held: a change after the gap report is sent to the new node, which walks it the same (socket.ts noteGapFrame).
    const direction = gapDirection(pressedKeys, getStickDirection());
    // A node that walks the reported gap takes the first step as walked, in any direction (gapStepMs).
    const reports = getGapReports();
    const walkedOn = direction !== "" && (reports || direction === getWalkAtSwitch());
    const started = currentPlayer.handoffWalk !== undefined || (reports && gapWalkStarted());
    const stepMs = gapStepMs(deltaTime * 1000, started, now, newest, getLateness(), walkedOn);
    // A turn or a key let go first walks the walk going on to the end of its tick, where the node ends it (socket.ts finishGapWalk).
    const finished = finishGapWalk(direction);
    if (finished && !predictsGap()) advanceSelf(currentPlayer, finished.walk, finished.ms, window.mapData);
    // The keys held walk only the part of the frame a finish did not already walk (socket.ts gapFrameMs).
    const walkMs = gapFrameMs(stepMs);
    // Counted from the last echo's time, the time gapStepMs measures the first step from.
    noteGapFrame(direction, direction ? walkMs : 0, now, newest && !newest.predicted ? newest.t + Math.max(0, getLateness()) : null);
    // The walk played here walks and poses the player through the gap (stepSelfPrediction): only the report is made here.
    if (!predictsGap()) advanceSelf(currentPlayer, direction, walkMs, window.mapData);
    // Posed as the node will pose the walk it reports: a key let go stands the player, a turn faces the new way (gappose.ts).
    const pose = reports && !predictsGap() && currentPlayer.layeredAnimation ? gapPose(currentPlayer.layeredAnimation.currentAnimationName, direction) : null;
    if (pose) {
      currentPlayer.lastDirection = pose.slice(pose.indexOf("_") + 1);
      currentPlayer.animation = null;
      void changeLayeredAnimation(currentPlayer.layeredAnimation, pose);
    }
  }

  stepSelfPrediction(currentPlayer, deltaTime * 1000, now);
  smoothPlayerRenderPositions(playersArray, now);
  glideCarried(playersArray, now);

  // Who is going into or coming out of a portal: drawn walking on into it, or out of it (portaltransit.ts). Seen before
  // the camera, which keeps with the local player along such a walk.
  const transitNow = performance.now();
  observeTransit(playersArray, transitNow);
  prepareLanding(transitNow);

  tickCutscene(now);
  // (the zoom this frame is drawn at: the camera keeps a map's edges in place while the zoom eases)
  stepWorldZoom(now);
  updateCamera(currentPlayer, deltaTime * 60, currentPlayer?.renderPosition ? transit.cameraAt(transitNow, currentPlayer.renderPosition) : undefined);

  (window as any).cameraX = cameraX;
  (window as any).cameraY = cameraY;

  // The keys held through a portal do not walk until let go (portaltransit.ts HeldKeys): the far side is stood on,
  // facing down, not walked straight back up into the portal. Seen every frame, so a key let go is let go.
  if (transit.warps !== heldWarps) {
    heldWarps = transit.warps;
    heldThroughWarp.hold(pressedKeys, !!getStickDirection());
  }
  const walkKeys = heldThroughWarp.free(pressedKeys);
  resumeWalk(walkKeys);

  if (!getMovementAllowed()) lastDirection = "";

  // Arriving on a new map stops a walk still going, unless a movement key or the stick is held (mapstop.ts).
  const moveKeyHeld = ["KeyW", "KeyA", "KeyS", "KeyD"].some((k) => pressedKeys.has(k));
  if (stopAfterMapLoad.due(getMovementAllowed(), moveKeyHeld, !!getStickDirection())) {
    sendRequest({ type: "MOVEXY", data: "ABORT" });
    setIsMoving(false);
    lastDirection = "";
  }

  // An effect that keeps the player from stopping: they walk the way they look, and stop once it is over with no key held.
  const charge = chargeWalk.next(
    getMovementAllowed() && !isSelfDead() && selfCharging(currentPlayer, Date.now()), selfPrediction.walking(),
    facingOf(currentPlayer?.layeredAnimation?.currentAnimationName), moveKeyHeld || !!getStickDirection(), performance.now(),
  );
  if (charge) {
    sendRequest({ type: "MOVEXY", data: charge.toUpperCase() });
    lastDirection = "";
  }

  if (getMovementAllowed() && getIsMoving() && getIsKeyPressed() && !isSelfDead()) {
    if (document.activeElement === chatInput || document.activeElement === friendsListSearch) {
      setIsMoving(false);
      lastDirection = "";
      return;
    }

    const keys = walkKeys;
    let dir = "";
    if (keys.has("KeyW") && keys.has("KeyA")) dir = "UPLEFT";
    else if (keys.has("KeyW") && keys.has("KeyD")) dir = "UPRIGHT";
    else if (keys.has("KeyS") && keys.has("KeyA")) dir = "DOWNLEFT";
    else if (keys.has("KeyS") && keys.has("KeyD")) dir = "DOWNRIGHT";
    else if (keys.has("KeyW")) dir = "UP";
    else if (keys.has("KeyS")) dir = "DOWN";
    else if (keys.has("KeyA")) dir = "LEFT";
    else if (keys.has("KeyD")) dir = "RIGHT";
    if (dir && dir !== lastDirection) {
      sendRequest({ type: "MOVEXY", data: dir });
      lastDirection = dir;
      stopAfterMapLoad.walked();
    }
  } else if (getIsMoving() && !getIsKeyPressed()) {
    if (lastDirection !== "") sendRequest({ type: "MOVEXY", data: "ABORT" });
    setIsMoving(false);
    lastDirection = "";
  }

  chunkLoadThrottle++;
  if (chunkLoadThrottle >= 5) {
    loadVisibleChunks();
    chunkLoadThrottle = 0;
  }

  // (where WebGL draws the world, what is drawn on its canvas for the minimap goes before the frame, which covers it)
  const world = worldContext();
  if (world) frameDrawn(now);
  clearGameCanvas(ctx);
  applyWorldTransform(ctx, now);
  ctx.imageSmoothingEnabled = false;
  // WebGL draws the world where it is, also between two pixels, so it goes along evenly. Not the player, nor what they
  // wear: they stay on one pixel of the screen as they walk.
  worldShift = betweenPixels(smoothMapX, smoothMapY, now);
  world?.shift(worldShift.x, worldShift.y);
  const withPlayer = (own: boolean, draw: () => void) => {
    if (!world || !own) return draw();
    world.shift(0, 0);
    glowsOwn(true);
    draw();
    glowsOwn(false);
    world.shift(worldShift.x, worldShift.y);
  };
  // What lies over the characters is on a canvas of its own, or in WebGL on a layer, drawn on with the game's own context.
  const game = ctx, upperLayer = world ? game : aboveCtx;
  // So are ghosts, who keep their colors when the world has none.
  let ghosts = false;
  const drawGhost = (into: CanvasRenderingContext2D, draw: (on: CanvasRenderingContext2D) => void) => {
    if (!world) return draw(ghostCtx ?? into);
    world.onto("ghosts", !ghosts);
    ghosts = true;
    draw(game);
    world.onto("scene");
  };

  const viewportLeft = cameraX - window.innerWidth / 2;
  const viewportTop = cameraY - window.innerHeight / 2;
  const viewportRight = cameraX + window.innerWidth / 2;
  const viewportBottom = cameraY + window.innerHeight / 2;
  const padding = 256;

  const isInView = (x: number, y: number) =>
    x >= viewportLeft - padding &&
    y >= viewportTop - padding &&
    x <= viewportRight + padding &&
    y <= viewportBottom + padding;

  const visiblePlayers = playersArray.filter(p => {
    const inView = isInView(p.position.x, p.position.y);
    if (!inView) return false;
    if (cutsceneHidesPlayer(p.id === cachedPlayerId)) return false;
    // Own corpse stays visible; everyone else's despawns (no admin bypass).
    if (p.id === cachedPlayerId) {
      if (isReleaseHidden()) return false;
      return true;
    }
    if (p.isDead) return false;
    // Ghosts pending teleport render only once their spawn confirm lands.
    if (p.isGhost && p.ghostTeleportPending) return false;
    if (p.isStealth) return currentPlayer.isAdmin;
    return true;
  });

  if (currentPlayer) {
    const { health, total_max_health, mana, total_max_mana, absorbtion } = currentPlayer.stats;
    const healthPercent = (health / total_max_health) * 100;
    const manaPercent = (mana / total_max_mana) * 100;
    updateHealthBar(healthBar, healthPercent);
    updateManaBar(manaBar, manaPercent);
    showBarValue("health", health, total_max_health);
    showBarValue("mana", mana, total_max_mana);
    updateAbsorptionBar(absorbtion || 0, total_max_health);
    // A target that has wandered (or been left) too far away is dropped.
    dropDistantTarget(currentPlayer);
    updateUnitFrames(currentPlayer);
  }

  const visibleNpcs = cache.npcs.filter(npc =>
    !(npc as any).away && isInView(npc.position.x, npc.position.y)
  );

  // Collect particles by zIndex before rendering
  const particlesByLayer = new Map<number, Array<{
    particle: any;
    source: any;
    sourceType: 'npc' | 'effect';
  }>>();

  for (const npc of visibleNpcs) {
    if (npc.particles) {
      for (const particle of npc.particles) {
        if (particle.visible) {
          const zIndex = particle.zIndex || 0;
          if (!particlesByLayer.has(zIndex)) {
            particlesByLayer.set(zIndex, []);
          }
          particlesByLayer.get(zIndex)!.push({
            particle,
            source: npc,
            sourceType: 'npc'
          });
        }
      }
    }
  }

  const effectSources: EffectSource[] = [];
  fadeNames(!!cache.targetId || playersArray.some((p) => p.targeted));
  hoverOver(underMouse());
  const looks = showingLooks(visiblePlayers);
  for (const p of visiblePlayers) {
    const shown: any[] = [];
    let hits: Map<string, number> | null = null;
    for (const effect of p.activeEffects ?? []) if (effect.endTime > Date.now() && !isLook(effect) && Array.isArray(effect.particles)) {
      shown.push(...effect.particles);
      if (effect.hit) for (const particle of effect.particles) latest((hits ??= new Map()), particle.name, effect.hit);
    }
    const source = effectsOn(p, p.renderPosition.x, p.renderPosition.y, shown, hits);
    if (source) effectSources.push(wornOn(source, p));
    // The look of their class, where they are drawn: on a walk out of a portal along it, carried by an admin up with them.
    const at = hidesLook(p) ? null : transit.drawnAt(String(p.id), transitNow, p.renderPosition);
    if (!at) {
      dropLook(p);
      continue;
    }
    const look = lookOn(p, at.x, at.y - carries.height(p.id, transitNow), looks.has(String(p.id)) ? lookParticles(p.activeEffects) : null);
    if (look) effectSources.push(look);
  }
  effectSources.push(...creatureEffects(isInView));
  shareCrowd(effectSources.filter((source) => !source.wornBy || source.wornBy.id !== cachedPlayerId));
  const onCharacters = new Set(effectSources);
  // (spells that lie on the ground have as many again, so that a field full of them stays smooth)
  const overGround = effectsOverGround([...zonesWithParticles(), ...groundWithParticles(now), ...battleFires()]);
  const reach = 260;
  shareGround(overGround, (x, y) => x > viewportLeft - reach && x < viewportRight + reach && y > viewportTop - reach && y < viewportBottom + reach);
  effectSources.push(...overGround);
  for (const source of effectSources) for (const particle of source.particles) {
    const zIndex = particle.zIndex || EFFECT_Z;
    if (!particlesByLayer.has(zIndex)) particlesByLayer.set(zIndex, []);
    particlesByLayer.get(zIndex)!.push({ particle, source, sourceType: 'effect' });
  }

  const infinite = (window as any).tileEditor?.isActive && window.mapData?.infinite;
  if (infinite && !world) renderInfiniteZone();
  renderMap('below');
  // (WebGL's map begins with an empty canvas, and this lies round the map)
  if (infinite && world) renderInfiniteZone();

  const { x: offsetX, y: offsetY } = worldOffset(smoothMapX, smoothMapY);
  // the canvas's base transform (dpr, and on touch devices the 0.85 zoom: events.ts resizeGameCanvas), for the light map
  const baseTransform = ctx.getTransform();
  ctx.save();
  ctx.translate(offsetX, offsetY);
  setSpriteView(ctx.getTransform(), canvas.width, canvas.height);
  const placed = ctx.getTransform();
  const litFrame = lightDue(now, { a: placed.a, e: placed.e + worldShift.x, f: placed.f + worldShift.y }, canvas.width, canvas.height);
  restGlows(!litFrame);

  ctx.imageSmoothingEnabled = false;

  // Render particles with zIndex < 3 (lower layers) before NPCs
  const lowerZIndices = Array.from(particlesByLayer.keys())
    .filter(z => z < 3)
    .sort((a, b) => a - b);

  for (const zIdx of lowerZIndices) {
    const particlesAtLayer = particlesByLayer.get(zIdx);
    if (particlesAtLayer) {
      for (const { particle, source } of particlesAtLayer) {
        glowsUnder(onCharacters.has(source));
        withPlayer(source.wornBy?.id === cachedPlayerId, () => source.updateParticle(particle, source, ctx, deltaTime));
        glowsUnder(false);
      }
    }
  }

  if (groundIsMarked()) {
    // On a layer of its own, from which what stands on the ground is cut: it lies under gravestones and fences.
    world?.onto("worn", true);
    renderGroundAoeZones(ctx, now);
    if (world) {
      // (the map goes to its place by itself)
      const at = worldOffset(smoothMapX, smoothMapY);
      ctx.save();
      ctx.translate(-at.x, -at.y);
      renderMap('standing');
      ctx.restore();
      world.lay("covers", "destination-out");
      world.onto("scene");
      world.lay("worn");
    }
    // (it gives light: the dark leaves it as it is)
    const ground = ctx, smolder = () => drawSmoldering(ground, now);
    if (!world?.unlit(smolder)) smolder();
  }
  drawDuelOverlay(ctx);
  drawMarkedGround(ctx);
  renderDungeonPortalGround(ctx, performance.now(), isInView);
  // Reflections in the water (and any tile the map editor's Reflect tab marks), under everyone standing (reflection.ts)
  if (mapReflects(tilesetKey)) {
    const mirrored: Mirrored[] = [];
    for (const p of visiblePlayers) {
      // a ghost, or one hidden from sight, casts none
      if (p.isGhost || p.isStealth || p.isVanished) continue;
      const x = p.renderPosition?.x ?? p.position?.x, y = p.renderPosition?.y ?? p.position?.y;
      if (x === undefined || y === undefined) continue;
      mirrored.push({
        anim: p.layeredAnimation, x, y, scale: 1, feet: spriteOccluder(p.layeredAnimation, null, x, y, 1)[4],
        figure: p.layeredAnimation ? (on, turned) => p.renderAgain(on, turned) : undefined,
        effects: [p.effectSource, p.lookSource].filter(Boolean), smoke: smokeReach(p, now), size: sizeOf(p), heightOn: (at) => heightOn(p, y, at),
      });
    }
    for (const npc of visibleNpcs as any[]) {
      if (npc.hidden || !npc.position) continue;
      const { x, y } = npc.position;
      mirrored.push({ anim: npc.layeredAnimation, image: npc.staticImage, x, y, scale: 1, feet: spriteOccluder(npc.layeredAnimation, npc.staticImage, x, y, 1)[4] });
    }
    for (const c of creatures.values()) {
      if (c.state === "dead" || !isInView(c.renderX, c.renderY)) continue;
      const scale = c.scale > 0 ? c.scale : 1;
      mirrored.push({
        anim: c.anim, image: c.staticImage, x: c.renderX, y: c.renderY, scale, feet: spriteOccluder(c.anim, c.staticImage, c.renderX, c.renderY, scale)[4],
        figure: (on, turned) => drawCreatureAgain(on, c, turned), effects: (c as any).effectSource ? [(c as any).effectSource] : [], smoke: smokeReach(c, now),
      });
    }
    drawReflections(ctx, mirrored, tilesetKey);
  }

  renderSkeletons(ctx);
  // Footprints lie on the ground, under every character and under the water's waves (footprints.ts)
  renderFootprints(ctx, playersArray);
  renderFishing(ctx, deltaTime, playersArray);
    tickDeathOffer();
    tickReleaseCinematic();
    tickCorpseMarker();
    tickQuestMarkers();
    tickDeathWisps();
    tickGraveyardOffer();

  const npcEditor = (window as any).npcEditor;

  if (!world && ghostCanvas && ghostCtx) {
    if (ghostCanvas.width !== canvas.width || ghostCanvas.height !== canvas.height) {
      ghostCanvas.width = canvas.width;
      ghostCanvas.height = canvas.height;
      ghostCanvas.style.width = canvas.style.width;
      ghostCanvas.style.height = canvas.style.height;
    }
    clearLayer(ghostCtx);
    ghostCtx.setTransform(ctx.getTransform());
    ghostCtx.imageSmoothingEnabled = false;
  }

  // Chests lie on the ground, under everyone standing.
  (window as any).renderLootChests?.(ctx, cameraX, cameraY, cachedPlayerId);

  const targetedCreature = parseCreatureTarget(cache.targetId);
  const standing: Standing[] = [];
  // The player's own figure, for where something covers them (silhouette.ts).
  let ownFigure: ((on: CanvasRenderingContext2D) => void) | null = null;
  // Those walking through a portal whose feet are past its plane: drawn in its opening, on its picture (portalfx.ts).
  const through: PortalWalker[] = [];
  const scene = ctx;
  for (const npc of visibleNpcs) {
    // One that is not shown (what gives off a crystal's or a torch's particles) stands nowhere: before a lit portal each would
    // take a picture of its own (portalfx.ts drawStanding), with nothing on it.
    if (npc.hidden || npc.sound_npc) continue;
    standing.push({
      feet: spriteOccluder((npc as any).layeredAnimation, (npc as any).staticImage, npc.position.x, npc.position.y, 1)[4],
      x: npc.position.x,
      draw: (into = scene) => npc.show(into),
    });
  }
  // A ghost's Spirit Healer: seen by that ghost only, drawn with the ghosts (out of the grey world).
  const healer = isSelfGhost() ? spiritHealerHere() : null;
  if (healer && isInView(healer.x, healer.y)) {
    standing.push({
      feet: healer.y + PLAYER_FEET,
      x: healer.x,
      draw: (into = scene) => drawGhost(into, drawSpiritHealer),
    });
  }
  for (const p of visiblePlayers) {
    // Ghosts keep to their idle poses, whatever they do (layeredAnimation.ts).
    setGhostPose(p.layeredAnimation, !!p.isGhost);
    const show = (into: CanvasRenderingContext2D, draw: (on: CanvasRenderingContext2D) => void) => p.isGhost ? drawGhost(into, draw) : draw(into);
    // On a walk out of a portal they are drawn along it, and not at all until past its plane; gone into one, not here.
    const at = transit.drawnAt(String(p.id), transitNow, p.renderPosition);
    if (!at) continue;
    const out = transit.walkOutOf(String(p.id));
    if (out && at.y + PLAYER_FEET < out.foot) {
      through.push({ portal: out.portal, anim: p.layeredAnimation, x: at.x, y: at.y });
      continue;
    }
    const walked = at !== p.renderPosition;
    if (p.id === cachedPlayerId && !p.isGhost) ownFigure = (on) => p.showCovered(on, at.x, at.y);
    standing.push({
      feet: at.y + PLAYER_FEET,
      own: p.id === cachedPlayerId,
      x: at.x,
      draw: (into = scene) => show(into, (on) => walked ? showAt(p, at.x, at.y, on, currentPlayer) : p.show(on, currentPlayer)),
    });
  }
  // Those walking on into a portal, each where that walk is now, in front of its arch until they pass its plane,
  // then in its opening, walking up into it. One who has left the world is still animated here.
  for (const gone of transit.walkersAt(transitNow)) {
    const p = gone.ref;
    if (!p?.show || !isInView(gone.x, gone.y)) continue;
    setGhostPose(p.layeredAnimation, !!p.isGhost);
    steerWalkInPose(p, gone.walk, changeLayeredAnimation);
    // The walk out's poses are built while the walk in goes on, to be drawn from its first step (layerswitch.ts).
    warmPoses(p.layeredAnimation, ["walk_down", "idle_down"]);
    if (p.layeredAnimation && !playersArray.includes(p)) updateLayeredAnimation(p.layeredAnimation, deltaTime);
    if (gone.y + PLAYER_FEET < gone.foot) {
      through.push({ portal: gone.portal, anim: p.layeredAnimation, x: gone.x, y: gone.y });
      continue;
    }
    const show = (into: CanvasRenderingContext2D, draw: (on: CanvasRenderingContext2D) => void) => p.isGhost ? drawGhost(into, draw) : draw(into);
    standing.push({
      feet: gone.y + PLAYER_FEET,
      own: p.id === cachedPlayerId,
      x: gone.x,
      draw: (into = scene) => show(into, (on) => showAt(p, gone.x, gone.y, on, currentPlayer)),
    });
  }
  // The local player between their walk in and their walk out, standing on the portal's plane, never gone.
  const waiting = transit.waitingAt(transitNow);
  if (waiting?.ref?.show && isInView(waiting.x, waiting.y)) {
    const p = waiting.ref;
    setGhostPose(p.layeredAnimation, !!p.isGhost);
    steerWaitPose(p, waiting.key, waiting.pose, changeLayeredAnimation);
    if (p.layeredAnimation && !playersArray.includes(p)) updateLayeredAnimation(p.layeredAnimation, deltaTime);
    const show = (into: CanvasRenderingContext2D, draw: (on: CanvasRenderingContext2D) => void) => p.isGhost ? drawGhost(into, draw) : draw(into);
    standing.push({
      feet: waiting.y + PLAYER_FEET,
      own: true,
      x: waiting.x,
      draw: (into = scene) => show(into, (on) => showAt(p, waiting.x, waiting.y, on, currentPlayer)),
    });
  }
  for (const c of stepCreatures(isInView)) {
    if (cutsceneHidesCreatures()) continue;
    if (c.state === "dead") drawCreature(scene, c, c.id === targetedCreature);
    else standing.push({ feet: creatureFeetY(c), x: c.renderX, draw: (into = scene) => drawCreature(into, c, c.id === targetedCreature) });
  }
  // Mailboxes stand among them, at their foot.
  for (const box of (window as any).mailboxesHere?.(String(window.mapData?.name ?? "")) ?? []) {
    standing.push({ feet: box.y, draw: (into = scene) => (window as any).drawMailbox?.(into, box) });
  }
  // Crafting stations stand among them too, at their foot.
  for (const spot of (window as any).craftStationsHere?.(String(window.mapData?.name ?? "")) ?? []) {
    standing.push({ feet: spot.y, draw: (into = scene) => (window as any).drawCraftStation?.(into, spot) });
  }
  // Summoning stones stand among them, at their foot; the shadows they cast lie on the ground, under everyone standing.
  drawStoneShadows(scene);
  for (const stone of standingStones()) standing.push({ feet: stone.feet, prop: true, draw: (into = scene) => stone.draw(into) });
  // Gathering nodes stand among them too, with the profession editor's preview spots.
  for (const node of standingGatherNodes()) standing.push({ feet: node.feet, draw: (into = scene) => node.draw(into) });
  // Dungeon portals stand among them, at their foot.
  setPortalWalkers(through, transit.travellers());
  for (const portal of standingDungeonPortals(scene, performance.now(), isInView)) standing.push(portal);
  stepTornadoes(deltaTime, smoothMapX, smoothMapY);
  if (upperLayer) {
    for (const twister of standingTornadoes()) standing.push({ feet: twister.feet, draw: (into = scene) => twister.draw(into) });
  }
  // The smoke a character has left behind it, where something is between the two (smokedepth.ts).
  const trailsOver: Array<{ own: boolean; draw: (on: CanvasRenderingContext2D) => void }> = [];
  {
    const others = [...standing];
    const part = (host: object, feet: number, x: number, own: boolean) => {
      for (const trail of trailsOf(host, feet, others.filter((o) => o.feet !== feet || o.x !== x))) {
        if (trail.over) trailsOver.push({ own, draw: trail.draw });
        else standing.push({ feet: trail.feet, own, draw: (into = scene) => trail.draw(into) });
      }
    };
    for (const p of visiblePlayers) {
      const at = p.isGhost ? null : transit.drawnAt(String(p.id), transitNow, p.renderPosition);
      if (at) part(p, at.y + PLAYER_FEET, at.x, p.id === cachedPlayerId);
    }
    for (const c of creatures.values()) if (c.state !== "dead" && isInView(c.renderX, c.renderY)) part(c, creatureFeetY(c), c.renderX, false);
  }
  beginBodies(currentPlayer ?? null);
  for (const character of backToFront(standing)) withPlayer(character.own === true, () => drawStanding(scene, character));
  endBodies();

  renderCreatureEditorOverlays(ctx, String(window.mapData?.name ?? "").replace(".json", ""));
  renderGatherPreviewArea(ctx);

  renderLoot(ctx, cameraX, cameraY, canvas.width, canvas.height, cachedPlayerId);

  shareTrails(cache.projectiles, cachedPlayerId);
  for (let i = cache.projectiles.length - 1; i >= 0; i--) {
    const projectile = cache.projectiles[i];
    const elapsed = now - projectile.startTime;
    const progress = Math.min(elapsed / projectile.duration, 1);

    let endX: number;
    let endY: number;

    if ((projectile as any).isThrown) {
      endX = projectile.targetPos ? projectile.targetPos.x : projectile.currentX;
      endY = projectile.targetPos ? projectile.targetPos.y : projectile.currentY;
    } else {
      // Target is a player or a creature; follow whichever is still there.
      const creaturePos = creaturePositionFor(projectile.targetPlayerId);
      const targetPlayer = creaturePos ? null : playersArray.find(p => p.id === projectile.targetPlayerId);
      const end = creaturePos ?? targetPlayer?.position, host = creaturePos ? creatureHost(projectile.targetPlayerId) : targetPlayer;
      if (host && end && !(projectile as any).arrived) noteWay(host, Math.atan2(end.y - projectile.startY, end.x - projectile.startX));
      // Gone while it flew: it ends where it is, and what it left fades.
      if (!end) (projectile as any).arrived = true;
      endX = end?.x ?? projectile.currentX;
      endY = end?.y ?? projectile.currentY;
    }
    const arrived = !!(projectile as any).arrived;

    if (!arrived) {
      projectile.currentX = projectile.startX + (endX - projectile.startX) * progress;
      projectile.currentY = projectile.startY + (endY - projectile.startY) * progress;
    }

    let arcHeight = 0;
    let shadowX = projectile.currentX;
    let shadowY = projectile.currentY;
    if (!arrived && (projectile as any).isThrown) {
      arcHeight = 80 * 4 * progress * (1 - progress);
      shadowX = projectile.startX + (endX - projectile.startX) * progress;
      shadowY = projectile.startY + (endY - projectile.startY) * progress;
      projectile.currentY = shadowY - arcHeight;
    }

    // --- Render shadow for thrown projectiles ---
    if ((projectile as any).isThrown && arcHeight > 0) {
      ctx.save();
      const shadowScale = 1 - (arcHeight / 80) * 0.5;
      const shadowAlpha = 0.1 + (arcHeight / 80) * 0.25;
      ctx.globalAlpha = shadowAlpha;
      ctx.beginPath();
      ctx.ellipse(shadowX, shadowY, 8 * shadowScale, 4 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // --- The trail behind it: none is left out of sight ---
    if (projectile.particles?.length) {
      const seconds = Math.min(deltaTime, 0.1);
      if (!arrived) leaveTrail(projectile, seconds, isInView(projectile.currentX, projectile.currentY));
      drawTrail(projectile, ctx, seconds);
    }

    if (!arrived && isInView(projectile.currentX, projectile.currentY)) {
      ctx.save();

      // (what shines at its head is its picture)
      const icon = projectile.particles?.some((particle: any) => particle.static_light) ? null : cache.projectileIcons.get(projectile.spell);

      if (icon && icon.complete && icon.naturalWidth > 0) {
        const dx = endX - projectile.currentX;
        const dy = endY - projectile.currentY;
        const angle = Math.atan2(dy, dx) + Math.PI / 2;

        let iconSize = 24;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 8;

        ctx.translate(projectile.currentX, projectile.currentY);

        if ((projectile as any).isThrown) {
          const heightScale = 1 - (arcHeight / 80) * 0.3;
          iconSize = Math.max(16, 24 * heightScale);
          ctx.scale(heightScale, heightScale);
          const tumble = progress * Math.PI * 2;
          ctx.rotate(tumble);
        } else {
          ctx.rotate(angle);
        }

        ctx.drawImage(
          icon,
          -iconSize / 2,
          -iconSize / 2,
          iconSize,
          iconSize
        );

      }
      ctx.restore();
    }

    // It has hit: it is no longer drawn, and goes once what it left has faded.
    if (progress >= 1) (projectile as any).arrived = true;
    if ((projectile as any).arrived && !Object.values(projectile.particleArrays ?? {}).some((left) => (left as any[]).length > 0)) cache.projectiles.splice(i, 1);

  }

  ctx.restore();

  if (!world) clearAboveCanvas(ctx);

  // Other players' cast bars: cleared every frame and drawn in the world's place, above the light layer.
  if (!world && castbarCanvas && castbarCtx) {
    if (castbarCanvas.width !== canvas.width || castbarCanvas.height !== canvas.height) {
      castbarCanvas.width = canvas.width;
      castbarCanvas.height = canvas.height;
      castbarCanvas.style.width = canvas.style.width;
      castbarCanvas.style.height = canvas.style.height;
    }
    clearLayer(castbarCtx);
    castbarCtx.setTransform(ctx.getTransform());
    castbarCtx.imageSmoothingEnabled = false;
  }

  // The debug layer: cleared every frame and drawn in the world's place, like the layer above.
  if (debugLayerCanvas && debugLayerCtx) {
    if (debugLayerCanvas.width !== canvas.width || debugLayerCanvas.height !== canvas.height) {
      debugLayerCanvas.width = canvas.width;
      debugLayerCanvas.height = canvas.height;
      debugLayerCanvas.style.width = canvas.style.width;
      debugLayerCanvas.style.height = canvas.style.height;
    }
    clearLayer(debugLayerCtx);
    debugLayerCtx.setTransform(ctx.getTransform());
    debugLayerCtx.imageSmoothingEnabled = false;
  }
  /** Where debug drawing goes: the debug layer, over the whole world (USER REQUEST 2026-10-16). */
  const dbg = debugLayerCtx || ctx;

  world?.onto("over", true);
  renderMap('above', upperLayer ?? ctx);
  {
    const coverCtx = upperLayer ?? ctx;
    const at = worldOffset(smoothMapX, smoothMapY);
    coverCtx.save();
    coverCtx.translate(at.x, at.y);
    if (upperLayer) withPlayer(true, () => ownFigure?.(coverCtx));
    drawTornadoesOverCovers(coverCtx, !!upperLayer);
    coverCtx.restore();
  }

  // Render upper particles (zIndex >= 3) after upper map layers
  const upperCtx = upperLayer ?? ctx;
  upperCtx.save();
  const upperOffsetX = worldOffset(smoothMapX, smoothMapY).x;
  const upperOffsetY = worldOffset(smoothMapX, smoothMapY).y;
  upperCtx.translate(upperOffsetX, upperOffsetY);

  // Those on a character are hidden with it by what covers it; all others are over everything.
  const upperParticles = (on: CanvasRenderingContext2D, worn: boolean) => {
    for (const zIdx of upperZIndices) for (const { particle, source } of particlesByLayer.get(zIdx) ?? []) {
      if (onCharacters.has(source) === worn) withPlayer(source.wornBy?.id === cachedPlayerId, () => source.updateParticle(particle, source, on, deltaTime));
    }
  };

  // Get all zIndex values >= 3 and sort them
  const upperZIndices = Array.from(particlesByLayer.keys())
    .filter(z => z >= 3)
    .sort((a, b) => a - b);

  const any = upperZIndices.some((z) => particlesByLayer.get(z)!.some(({ source }) => onCharacters.has(source)));
  if (world) drawUnderCoversOn(world, any ? () => upperParticles(game, true) : null, signsWait());
  else if (aboveCtx) {
    drawUnderCovers(aboveCtx, aboveCanvas, any ? (on) => upperParticles(on, true) : null);
  } else upperParticles(upperCtx, true);
  for (const trail of trailsOver) withPlayer(trail.own, () => trail.draw(upperCtx));
  upperParticles(upperCtx, false);

  upperCtx.restore();
  world?.onto("scene");

  // Render graveyards and warps on top of all tile layers when tile editor is active
  const tileEditor = (window as any).tileEditor;
  if (tileEditor?.isActive) {
    dbg.save();
    const graveyardWarpOffsetX = worldOffset(smoothMapX, smoothMapY).x;
    const graveyardWarpOffsetY = worldOffset(smoothMapX, smoothMapY).y;
    dbg.translate(graveyardWarpOffsetX, graveyardWarpOffsetY);
    renderGraveyardsAndWarps(dbg, graveyardWarpOffsetX, graveyardWarpOffsetY);
    dbg.restore();
  }

  // Draw outline for hidden NPCs when NPC editor is active (z-index 15 - after upper particles)
  if (npcEditor?.isActive) {
    dbg.save();
    const npcOutlineOffsetX = worldOffset(smoothMapX, smoothMapY).x;
    const npcOutlineOffsetY = worldOffset(smoothMapX, smoothMapY).y;
    dbg.translate(npcOutlineOffsetX, npcOutlineOffsetY);

    drawSoundRanges(dbg);

    for (const npc of visibleNpcs) {
      if (npc.hidden) {
        dbg.strokeStyle = 'rgba(255, 80, 80, 0.7)';
        dbg.fillStyle = 'rgba(255, 80, 80, 0.1)';
        dbg.lineWidth = 1.5;
        dbg.setLineDash([]);
        // Draw centered square (16x16) - NPC visual center is at position + (16, 24)
        const squareSize = 16;
        const centerX = npc.position.x + 16;
        const centerY = npc.position.y + 24;
        dbg.fillRect(centerX - squareSize / 2, centerY - squareSize / 2, squareSize, squareSize);
        dbg.strokeRect(centerX - squareSize / 2, centerY - squareSize / 2, squareSize, squareSize);

        // Draw NPC ID above the square
        dbg.font = 'bold 13px monospace';
        dbg.textAlign = 'center';
        dbg.shadowColor = 'rgba(0, 0, 0, 0.8)';
        dbg.shadowBlur = 4;
        dbg.shadowOffsetX = 0;
        dbg.shadowOffsetY = 0;
        dbg.fillStyle = 'rgba(255, 100, 100, 1)';
        dbg.fillText(`#${npc.id}`, centerX, centerY - squareSize / 2 - 5);
        dbg.shadowColor = 'transparent';
      }
    }
    dbg.restore();
  }

  dbg.save();
  dbg.translate(offsetX, offsetY);
  dbg.imageSmoothingEnabled = false;

  if (editorOverlays.collision && window.mapData) {
    drawMarkedTiles(dbg, (name) => name.includes('collision'), 'rgba(255, 0, 0, 0.2)', 'rgba(255, 0, 0, 0.6)');
  }

  if (editorOverlays.noPvp && window.mapData) {
    drawMarkedTiles(dbg, (name) => name.includes('nopvp') || name.includes('no-pvp'), 'rgba(0, 255, 0, 0.2)', 'rgba(0, 255, 0, 0.6)');
  }

  const shadowLayerNames = window.mapData?.shadowLayerNames;
  if (editorOverlays.shadows && window.mapData && shadowLayerNames && shadowLayerNames.length > 0) {

    // Camera-position cache key (recompute every tile-width of movement)
    const tw = window.mapData.tilewidth;
    const th = window.mapData.tileheight;
    const worldOX = -offsetX;
    const worldOY = -offsetY;
    const camKey = `${Math.floor(worldOX / tw)},${Math.floor(worldOY / th)}`;

    const silCacheRoot = '__shadowSilCache';
    const silCache = (window as any)[silCacheRoot] as Record<string, [number,number,number,number][]> || {};
    (window as any)[silCacheRoot] = silCache;

    let allEdges = silCache[camKey];
    if (!allEdges) {
      // --- Always-cached tileset lookup (built once) ---
      const tsKey = '__shadowTsAll';
      let tsAll = (window as any)[tsKey] as Map<number, { tileset: any; image: HTMLImageElement }> | undefined;
      if (!tsAll) {
        tsAll = new Map();
        for (let i = 0; i < window.mapData.tilesets.length; i++) {
          const ts = window.mapData.tilesets[i];
          const img = window.mapData.images[i];
          if (img && img.complete && img.naturalWidth > 0) {
            for (let gid = ts.firstgid; gid < ts.firstgid + ts.tilecount; gid++) {
              tsAll.set(gid, { tileset: ts, image: img });
            }
          }
        }
        (window as any)[tsKey] = tsAll;
      }

      // --- Offscreen silhouette canvas (viewport-sized) ---
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let silCanvas = (window as any).__shadowSilCanvas as HTMLCanvasElement | undefined;
      if (!silCanvas || silCanvas.width !== vw || silCanvas.height !== vh) {
        silCanvas = document.createElement('canvas');
        silCanvas.width = vw;
        silCanvas.height = vh;
        (window as any).__shadowSilCanvas = silCanvas;
      }
      const sctx = silCanvas.getContext('2d')!;
      sctx.clearRect(0, 0, vw, vh);
      sctx.imageSmoothingEnabled = false;
      sctx.save();
      sctx.translate(offsetX, offsetY);

      // Draw every shadow tile into the silhouette canvas
      const shadowNameSet = new Set(shadowLayerNames.map((n: string) => n.toLowerCase()));
      const visibleChunks = getVisibleChunksCached();

      for (const chunk of visibleChunks) {
        const chunkData = window.mapData.loadedChunks.get(`${chunk.x}-${chunk.y}`);
        if (!chunkData) continue;
        const layers = chunkData.layers.filter((l: any) =>
          l.name && shadowNameSet.has(l.name.toLowerCase())
        );
        if (layers.length === 0) continue;
        const bcx = chunk.x * window.mapData.chunkSize;
        const bcy = chunk.y * window.mapData.chunkSize;

        for (const sl of layers) {
          if (!sl.data) continue;
          for (let y = 0; y < chunkData.height; y++) {
            for (let x = 0; x < chunkData.width; x++) {
              const gid = sl.data[y * chunkData.width + x];
              if (gid === 0) continue;
              const info = tsAll.get(gid & 0x0FFFFFFF);
              if (!info) continue;
              const ts = info.tileset; const img = info.image;
              const li = (gid & 0x0FFFFFFF) - ts.firstgid;
              const tpr = Math.floor(ts.imagewidth / ts.tilewidth);
              const sx = (li % tpr) * ts.tilewidth;
              const sy = Math.floor(li / tpr) * ts.tileheight;
              const dx = (bcx + x) * tw;
              const dy = (bcy + y) * th;
              sctx.drawImage(img, sx, sy, ts.tilewidth, ts.tileheight, dx, dy, tw, th);
            }
          }
        }
      }
      sctx.restore();

      // Edge-detect: horizontal edges (bottom-facing) + vertical edges (right-facing)
      const imgData = sctx.getImageData(0, 0, vw, vh);
      const d = imgData.data;

      const hedges: [number,number,number,number][] = []; // horizontal runs
      const vedges: [number,number,number,number][] = []; // vertical runs

      // Bottom-facing edges: scan each row for a>=64 && below<64
      for (let py = 0; py < vh; py++) {
        let runStart = -1;
        for (let px = 0; px < vw; px++) {
          const a = d[(py * vw + px) * 4 + 3];
          const below = py + 1 < vh ? d[((py + 1) * vw + px) * 4 + 3] : 0;
          if (a >= 64 && below < 64) {
            if (runStart === -1) runStart = px;
          } else {
            if (runStart !== -1) { hedges.push([runStart - offsetX, py - offsetY, px - offsetX, py - offsetY]); runStart = -1; }
          }
        }
        if (runStart !== -1) hedges.push([runStart - offsetX, py - offsetY, vw - offsetX, py - offsetY]);
      }

      // Right-facing edges: scan each column for a>=64 && right<64
      for (let px = 0; px < vw; px++) {
        let runStart = -1;
        for (let py = 0; py < vh; py++) {
          const a = d[(py * vw + px) * 4 + 3];
          const right = px + 1 < vw ? d[(py * vw + (px + 1)) * 4 + 3] : 0;
          if (a >= 64 && right < 64) {
            if (runStart === -1) runStart = py;
          } else {
            if (runStart !== -1) { vedges.push([px - offsetX, runStart - offsetY, px - offsetX, py - offsetY]); runStart = -1; }
          }
        }
        if (runStart !== -1) vedges.push([px - offsetX, runStart - offsetY, px - offsetX, vh - offsetY]);
      }

      allEdges = hedges.concat(vedges);
      silCache[camKey] = allEdges;
    }

    // Draw cached edges (already in world-space, ctx is translated)
    if (allEdges.length > 0) {
      dbg.strokeStyle = 'rgba(255, 255, 0, 0.9)';
      dbg.lineWidth = 1.5;
      dbg.beginPath();
      for (const [x1, y1, x2, y2] of allEdges) {
        dbg.moveTo(x1, y1);
        dbg.lineTo(x2, y2);
      }
      dbg.stroke();
    }
  }

  if (editorOverlays.grid && window.mapData) {
    const visibleChunks = getVisibleChunksCached();

    dbg.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    dbg.lineWidth = 1;

    // One path for every line, stroked once: a stroke per line was over a thousand draw calls a frame.
    dbg.beginPath();
    for (const chunk of visibleChunks) {
      const chunkPixelSize = window.mapData.chunkSize * window.mapData.tilewidth;
      const chunkWorldX = chunk.x * chunkPixelSize;
      const chunkWorldY = chunk.y * chunkPixelSize;

      for (let x = 0; x <= window.mapData.chunkSize; x++) {
        const lineX = chunkWorldX + (x * window.mapData.tilewidth);
        dbg.moveTo(lineX, chunkWorldY);
        dbg.lineTo(lineX, chunkWorldY + chunkPixelSize);
      }

      for (let y = 0; y <= window.mapData.chunkSize; y++) {
        const lineY = chunkWorldY + (y * window.mapData.tileheight);
        dbg.moveTo(chunkWorldX, lineY);
        dbg.lineTo(chunkWorldX + chunkPixelSize, lineY);
      }
    }
    dbg.stroke();
  }

  dbg.restore();

  if ((window as any).tileEditor) {
    ctx.save();
    const { x: offsetX, y: offsetY } = worldOffset(smoothMapX, smoothMapY);
    ctx.translate(offsetX, offsetY);
    (window as any).tileEditor.renderPreview();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.imageSmoothingEnabled = false;

  const castNow = performance.now();
  for (const p of visiblePlayers) p.endCast(castNow);
  // What is said over the heads, the numbers, the marks and the plates, one over the other. All of it is over the light, so it shows at
  // night, and nothing in the world covers it.
  const drawOverHeads = (bubbleCtx: CanvasRenderingContext2D) => {
    drawFloatingTexts(bubbleCtx, (playerId) => {
      const p = playersArray.find((pl: any) => pl.id === playerId);
      return p ? { x: p.renderPosition?.x ?? p.position.x, y: (p.renderPosition?.y ?? p.position.y) - 10 } : null;
    }, (playerId, draw) => withPlayer(playerId === cachedPlayerId, draw));
    for (const p of visiblePlayers) withPlayer(p.id === cachedPlayerId, () => p.showDamageNumbers(bubbleCtx));
    // (the clouds of those who type first: what is said lies over them, and so do the plates)
    for (const p of visiblePlayers) if (p.typing) withPlayer(p.id === cachedPlayerId, () => {
      const spot = typingSpot(p);
      drawTypingCloud(bubbleCtx, snapWorld(p.renderPosition.x + spot.x), snapWorld(p.renderPosition.y - spot.up));
    });
    for (const p of visiblePlayers) {
      if (!p.targeted || !p.renderPosition) continue;
      // (over the plate and the effects on it)
      drawTargetArrow(bubbleCtx, p.renderPosition.x, p.renderPosition.y - p.overHead(false) - ARROW_OVER_PLATE, TARGET_ARROWS.player);
    }
    const targetCreatureId = parseCreatureTarget(cache.targetId);
    const targetCreature = targetCreatureId === null ? undefined : creatures.get(targetCreatureId);
    const creatureArrow = targetCreature ? targetArrowFor(targetCreature) : null;
    if (creatureArrow) {
      bubbleCtx.save();
      bubbleCtx.globalAlpha = creatureArrow.alpha;
      drawTargetArrow(bubbleCtx, creatureArrow.x, creatureArrow.tipY, creatureArrow.palette);
      bubbleCtx.restore();
    }
    for (const p of visiblePlayers) {
      // Render stunned indicator above stunned players
      if (Array.isArray(p.activeEffects)) {
        const isStunned = p.activeEffects.some((e: any) => e.id?.startsWith && e.id.startsWith("stun:") && e.endTime > Date.now());
        if (isStunned) {
          const now = performance.now();
          const sx = p.renderPosition?.x ?? p.position.x;
          const frameH = 64;
          const sy = (p.renderPosition?.y ?? p.position.y) - frameH / 2 + 4;
          withPlayer(p.id === cachedPlayerId, () => {
          bubbleCtx.save();
          for (let i = 0; i < 3; i++) {
            const angle = (now * 0.002 + i * Math.PI * 2 / 3) % (Math.PI * 2);
            const radius = 10;
            const sx2 = sx + Math.cos(angle) * radius;
            const sy2 = sy + Math.sin(angle) * radius * 0.6;
            const starSize = 3 + Math.sin(now * 0.005 + i) * 1;
            bubbleCtx.fillStyle = '#ffd700';
            bubbleCtx.beginPath();
            bubbleCtx.arc(sx2, sy2, starSize, 0, Math.PI * 2);
            bubbleCtx.fill();
            bubbleCtx.strokeStyle = '#ff8c00';
            bubbleCtx.lineWidth = 1;
            bubbleCtx.stroke();
          }
          bubbleCtx.restore();
          });
        }
      }
    }
    for (const plate of takePlates()) withPlayer(plate.own, () => plate.draw(bubbleCtx));
    // Words last of all: no plate, of whoever stands beside the one who speaks, may cover them.
    for (const npc of visibleNpcs) npc.dialogue(bubbleCtx);
    for (const p of visiblePlayers) withPlayer(p.id === cachedPlayerId, () => p.showChat(bubbleCtx, currentPlayer));
  };
  /** What stands at the feet of ghosts: over the light too, but what covers them covers it. */
  const drawFeet = (on: CanvasRenderingContext2D) => { for (const sign of takeSigns()) withPlayer(sign.own, () => sign.draw(on)); };
  const barCtx = castbarCtx ?? ctx;
  if (!world) {
    if (barCtx !== ctx) {
      barCtx.save();
      barCtx.translate(offsetX, offsetY);
    }
    drawOverHeads(barCtx);
    if (barCtx !== ctx) barCtx.restore();
  }

  ctx.restore();

  // Additive light map: glowing emitters brighten the darkened night scene.
  if (litFrame) renderLightMap(canvas, baseTransform, offsetX, offsetY);

  if (!(window as any).__firstFrameRendered && window.mapData) {
    (window as any).__firstFrameRendered = true;
  }

  // (the key hints go with the rest of the HUD while a scene hides it)
  if (!cutsceneHidesHud()) {
    renderLootInteractionHint(ctx, cameraX, cameraY, canvas.width, canvas.height, (window as any)._lootPickupProgress || 0, cachedPlayerId);

    (window as any).renderChestInteractionHint?.(ctx, cameraX, cameraY, canvas.width, canvas.height, (window as any).chestInteractionProgress || 0, cachedPlayerId);
    // E loots a corpse beside the player before anything else, so then only the corpse has the E badge.
    const corpseNear = renderCorpseLootHint(ctx);
    const talkTo = corpseNear ? null : getNearestNpcId();
    (window as any).renderMailboxHint?.(ctx, corpseNear || (talkTo !== null && canInteractWith(talkTo)));
    (window as any).renderCraftStationHint?.(ctx, corpseNear || (talkTo !== null && canInteractWith(talkTo)));
    // and over the corpse something can be done on, or the gathering node E would gather, when E does nothing else there
    const taken = corpseNear || (talkTo !== null && canInteractWith(talkTo));
    renderGatherHint(ctx, (!corpseNear && renderFlagHint(ctx)) || renderBodyHint(ctx, taken) || taken);

    renderNpcInteractBadge(ctx, cameraX, cameraY, canvas.width, canvas.height, talkTo);
  }

  // Screen-space editor panel (resets the transform itself).
  renderThreatPanel(ctx);

  if (world) {
    // Everything over each other, as the 2D renderer has it on the page: the world and its ghosts, what is over them, the
    // weather, the light. What is over the heads and at the feet is over the light, so it shows at night.
    const grey = worldGrey();
    if (grey) world.fade(grey);
    if (ghosts) world.lay("ghosts");
    world.lay("over", "source-over", grey);
    if (weatherWaits && weatherType) {
      world.keep();
      weather(weatherType, currentWeatherData);
    }
    weatherWaits = false;
    world.show(skylight(now, canvas.width, canvas.height), litLayers());
    ctx.save();
    ctx.setTransform(baseTransform);
    ctx.translate(offsetX, offsetY);
    if (signsWait()) drawSignsOn(world, () => drawFeet(game));
    drawOverHeads(ctx);
    ctx.restore();
    world.flush();
  }
  drawCutsceneLayer();
  captureFrame(viewLoaded);

  setSpriteView(null);
  askFrame();
  if (!world) frameDrawn(now);
}

setFrameDrawer(() => {
  if (performance.now() - animationFrameAt > ANIMATION_FRAMES_GONE_MS) animationLoop();
});
animationLoop();

function setDirection(dir: string) {
  lastDirection = dir;
}

function setCameraX(x: number) {
  cameraX = x;
}

function setCameraY(y: number) {
  cameraY = y;
}

function getCameraX() {
  return cameraX;
}

function getCameraY() {
  return cameraY;
}

(window as any).cameraX = cameraX;
(window as any).cameraY = cameraY;

function getWeatherType() {
  return weatherType;
}

function setWeatherType(type: string | null) {
  weatherType = type;
  // (for the NPCs' shadows, as the players' are: none in a thunderstorm; liveweather.ts)
  setLiveWeatherType(type);
  updateWeatherSound(weatherType, currentWeatherData);
}

function setWeatherData(data: any) {
  currentWeatherData = data;
  // the wind that particles affected by weather are carried by (liveweather.ts)
  setLiveWeather(data);
  updateWeatherSound(weatherType, currentWeatherData);
}

function getWeatherData() {
  return currentWeatherData;
}

setInterval(() => updateWeatherSound(weatherType, currentWeatherData), WEATHER_SOUND_EVERY);

function resetCameraInitialized() {
  cameraInitialized = false;
}

function initializeCamera(x: number, y: number) {
  if (!cameraInitialized) {
    cameraX = x;
    cameraY = y;
    smoothMapX = x;
    smoothMapY = y;
    cameraInitialized = true;
  }
}

function setPendingRequest(value: boolean) {
  pendingRequest = value;
}

function getPendingRequest(): boolean {
  return pendingRequest;
}

export {
  lastDirection,
  setDirection,
  canvas,
  setCameraX,
  setCameraY,
  getCameraX,
  getCameraY,
  setWeatherType,
  getWeatherType,
  setWeatherData,
  getWeatherData,
  initializeCamera,
  resetCameraInitialized,
  setPendingRequest,
  getPendingRequest,
  recordChunkLoadTime,
  clearChunkTracking,
  deleteChunkTracking
};

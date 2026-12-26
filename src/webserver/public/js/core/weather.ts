import { weatherCanvas, weatherCtx } from "./ui.ts";
import { clearLayer } from "./layerclear.ts";
import {
  windBurst,
  calculateWindSpeed
} from "./windphysics.ts";
import { windStreaks } from "./windstreaks.ts";
import { windGust } from "./windgust.ts";
import { drawSandstorm } from "./sandstorm.ts";
import { drawBlizzard } from "./blizzard.ts";
import { rainUnderBlizzard } from "./zonelogic.ts";
import { drawFog } from "./fog.ts";
import { setWeatherSound, playEffect, loadEffect, soundLength } from "./audio.js";
import { worldZoom } from "./worldzoom.js";
import { flashEnd, flashLevel, flashPulses, stormSwell, thunderFor, THUNDER_FAR, type FlashPulse } from "./storm.ts";
import { epilepsyMode } from "./accessibility.ts";
import { cloudCoverOf, drawCloudShadows } from "./cloudshadows.ts";
import { getDaylight } from "./ambience.ts";
import { cameraShift, wrapped } from "./weatherdrift.ts";
import { worldContext } from "./gamecanvas.js";
import { stormTints } from "./zonestorm.ts";

const isMobileDevice = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
const buffer = 200;
let width: number = window.innerWidth + buffer * 2;
let height: number = (window.visualViewport?.height || window.innerHeight) + buffer * 2;

function resizeWeatherCanvas(): void {
  const rawDpr = window.devicePixelRatio || 1;
  const dpr = isMobileDevice ? Math.min(rawDpr, 2) : rawDpr;
  width = window.innerWidth + buffer * 2;
  height = (window.visualViewport?.height || window.innerHeight) + buffer * 2;
  // (WebGL draws it with the world)
  if (worldContext()) return;

  const targetWidth = Math.round(width * dpr);
  const targetHeight = Math.round(height * dpr);

  if (weatherCanvas.width === targetWidth && weatherCanvas.height === targetHeight) {
    return;
  }

  weatherCanvas.width = targetWidth;
  weatherCanvas.height = targetHeight;
  weatherCanvas.style.width = width + "px";
  weatherCanvas.style.height = height + "px";

  if (weatherCtx) {
    weatherCtx.setTransform(1, 0, 0, 1, 0, 0);
    weatherCtx.scale(dpr, dpr);
  }
}

resizeWeatherCanvas();

window.addEventListener("resize", resizeWeatherCanvas);
window.visualViewport?.addEventListener("resize", resizeWeatherCanvas);
window.addEventListener("viewframe", resizeWeatherCanvas);

let cameraOffsetX = 0;
let cameraOffsetY = 0;
/** How far the ground has moved under the canvas, in canvas px (the camera's way at the zoom): what lies on the ground is kept against it. */
let groundX = 0;
let groundY = 0;
/** The part of it that the rain and snow in the air have not been moved by yet. */
let movedX = 0;
let movedY = 0;
/** Where the player is, in world px: a sandstorm is only drawn when they stand in a desert. */
let focusX = 0;
let focusY = 0;
/** How much of the blizzard showed last frame, 0 to 1: the rain gives way to it (a snow zone's weather falls as its snow). */
let blizzardShown = 0;
/** How much rain and snow is falling now, 0 to 1: eased toward what the weather says, so a change of weather, or the
 * server's slow turn from one weather to the next, never makes it all start or stop at once. */
let rainShown = 0, snowShown = 0;
/** How long the rain or snow takes to come most of the way to a new amount, in ms. */
const FALL_EASE_MS = 6000;

let lastFrameTime = performance.now();
const TARGET_FPS = 60;
const FRAME_TIME = 1000 / TARGET_FPS;

class SplashParticle {
  groundX = 0;
  groundY = 0;
  alpha = 0;
  radius = 0;
  maxRadius = 0;
  growthRate = 0;
  active = false;

  init(x: number, y: number, depthFactor: number = 1) {

    this.groundX = x + groundX;
    this.groundY = y + groundY;
    this.alpha = 0.8;
    this.radius = 1;

    this.maxRadius = (3 + Math.random() * 3) * depthFactor;
    this.growthRate = 0.5 * depthFactor;
    this.active = true;
  }

  update(deltaTime: number) {
    if (!this.active) return;
    this.alpha -= 0.05 * deltaTime;
    this.radius += this.growthRate * deltaTime;
    if (this.alpha <= 0 || this.radius >= this.maxRadius * 2) this.active = false;
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (!this.active) return;

    const screenX = this.groundX - groundX;
    const screenY = this.groundY - groundY;

    if (screenX < -50 || screenX > width + 50 || screenY < -50 || screenY > height + 50) return;

    ctx.strokeStyle = `rgba(200,230,255,${this.alpha})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(screenX, screenY, this.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
}

class RainParticle {
  x = 0;
  y = 0;
  speed = 0;
  length = 0;
  tilt = 0;
  opacity = 0;
  trail: Array<{ x: number; y: number; alpha: number }> = [];
  splashHeight = 0;

  constructor(spawnY?: number) {
    this.reset(spawnY);
  }

  reset(spawnY?: number) {
    this.x = Math.random() * width;
    this.y = spawnY ?? Math.random() * height;
    this.speed = 30 + Math.random() * 20;

    const baseLength = 2;
    this.length = baseLength;
    this.tilt = -0.5 + Math.random();
    this.opacity = 0.8 + Math.random() * 0.2;
    this.trail = [];

    this.splashHeight = height * (0.4 + Math.random() * 0.6);
  }

  /** The camera moved by (dx, dy): the drop stays over the ground it falls on. One left behind comes in on the other side. */
  shift(dx: number, dy: number) {
    this.y -= dy;
    this.splashHeight -= dy;
    const x = wrapped(this.x - dx, 0, width);
    if (x !== this.x - dx) this.trail = [];
    else for (const point of this.trail) { point.x -= dx; point.y -= dy; }
    this.x = x;
  }

  update(deltaTime: number, windSpeed: number = 0, windDirection: string | null = null) {
    this.y += this.speed * deltaTime;

    // Apply wind force to horizontal movement
    let windTilt = this.tilt;
    if (windDirection && (windDirection === 'left' || windDirection === 'right')) {
      const windDirectionRad = (windDirection === 'left' ? 180 : 0) * Math.PI / 180;
      windTilt = Math.cos(windDirectionRad) * windSpeed * 0.5;
    }

    this.x += windTilt * deltaTime;

    this.trail.push({ x: this.x, y: this.y, alpha: this.opacity });
    if (this.trail.length > this.length) this.trail.shift();

    if (this.y >= this.splashHeight && this.trail.length > 0) {
      const splash = splashPool.find(s => !s.active);
      if (splash) {

        const depthFactor = this.splashHeight / height;
        splash.init(this.x, this.splashHeight, depthFactor);
      }

      this.reset(0);
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (this.trail.length < 2) return;

    ctx.strokeStyle = `rgba(200,230,255,${this.opacity})`;
    ctx.lineWidth = 1;
    ctx.lineCap = "round";

    ctx.beginPath();
    const first = this.trail[0];
    ctx.moveTo(first.x, first.y);
    for (const point of this.trail) {
      ctx.lineTo(point.x, point.y);
    }
    ctx.stroke();
  }
}

class SnowParticle {
  x = 0;
  y = 0;
  speed = 0;
  size = 0;
  opacity = 0;
  windSpeed = 0;
  turbulence = 0;
  rotation = 0;
  rotationSpeed = 0;
  time = 0;
  depth = 0;
  meltHeight = 0;

  constructor(spawnY?: number) {
    this.reset(spawnY);
  }

  reset(spawnY?: number) {
    this.x = Math.random() * width;
    this.y = spawnY ?? Math.random() * height;

    this.depth = Math.random();
    const depthFactor = 0.3 + this.depth * 0.7;

    this.speed = (4 + Math.random() * 8) * depthFactor;
    this.size = (1 + Math.random() * 1.5) * depthFactor;
    this.opacity = (0.85 + Math.random() * 0.15);

    this.windSpeed = (3 + Math.random() * 5) * depthFactor;
    this.turbulence = Math.random() * 2;

    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 0.1 * depthFactor;
    this.time = Math.random() * 100;

    this.meltHeight = height * (0.4 + Math.random() * 0.6);
  }

  /** The camera moved by (dx, dy): the flake stays over the ground it falls on. One left behind comes in on the other side. */
  shift(dx: number, dy: number) {
    this.x = wrapped(this.x - dx, -50, width + 50);
    const y = wrapped(this.y - dy, -50, height + 50);
    // (one come in on the other side has a new spot to melt at)
    this.meltHeight = y === this.y - dy ? this.meltHeight - dy : y + height * (0.1 + Math.random() * 0.6);
    this.y = y;
  }

  update(deltaTime: number, windSpeed: number = 0, windDirection: string | null = null) {

    this.y += this.speed * deltaTime;

    // Use provided wind speed if available, otherwise use the particle's internal wind speed
    const effectiveWindSpeed = windSpeed || this.windSpeed;

    // Apply wind force to horizontal movement
    let windTilt: number;
    if (windDirection && (windDirection === 'left' || windDirection === 'right')) {
      const windDirectionRad = (windDirection === 'left' ? 180 : 0) * Math.PI / 180;
      windTilt = Math.cos(windDirectionRad) * effectiveWindSpeed * 0.5;
    } else {
      // Use default wind behavior when no specific direction
      windTilt = effectiveWindSpeed * deltaTime;
    }

    this.x += windTilt * deltaTime;

    this.time += 0.02 * deltaTime;
    this.x += Math.sin(this.time * this.turbulence) * 0.8 * deltaTime;
    this.y += Math.cos(this.time * this.turbulence * 0.7) * 0.3 * deltaTime;

    this.rotation += this.rotationSpeed * deltaTime;

    if (this.y >= this.meltHeight) {
      const melt = meltPool.find(m => !m.active);
      if (melt) {
        melt.init(this.x, this.meltHeight, this.size);
      }

      this.reset(-20);
    }

    // (blown out on one side it comes in on the other)
    this.x = wrapped(this.x, -50, width + 50);
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.globalAlpha = this.opacity;
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);

    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.beginPath();
    ctx.arc(0, 0, this.size, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.arc(0, 0, this.size * 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

/** Below this temperature (Fahrenheit, as the weather table keeps it) rain falls as snow. */
const FREEZING = 32;
/** A weather sent without a precipitation falls this much of the full amount: the rain and snow there always was. */
const USUAL_FALL = 0.8;
/** A weather named for what falls never falls less than this, whatever its precipitation says. */
const LEAST_FALL = 0.1;

/** How much of the full rain or snow is drawn, 0 to 1, from the weather's precipitation (0 to 100). */
function fallShare(weatherData: any): number {
  const precipitation = Number(weatherData?.precipitation ?? NaN);
  if (!Number.isFinite(precipitation)) return USUAL_FALL;
  return Math.min(1, Math.max(LEAST_FALL, precipitation / 100));
}

// The full amounts: a precipitation of 80 (the seeded thunderstorm) draws what was always drawn, 100 a quarter more.
const rainParticles: RainParticle[] = [];
const rainCount = isMobileDevice ? 31 : 125;
for (let i = 0; i < rainCount; i++) {
  rainParticles.push(new RainParticle(Math.random() * height));
}

class MeltParticle {
  groundX = 0;
  groundY = 0;
  alpha = 0;
  size = 0;
  active = false;

  init(x: number, y: number, snowSize: number) {
    this.groundX = x + groundX;
    this.groundY = y + groundY;
    this.alpha = 0.6;
    this.size = snowSize * 1.5;
    this.active = true;
  }

  update(deltaTime: number) {
    if (!this.active) return;
    this.alpha -= 0.025 * deltaTime;
    this.size += 0.15 * deltaTime;
    if (this.alpha <= 0) this.active = false;
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (!this.active) return;

    const screenX = this.groundX - groundX;
    const screenY = this.groundY - groundY;

    if (screenX < -50 || screenX > width + 50 || screenY < -50 || screenY > height + 50) return;

    ctx.fillStyle = `rgba(210,230,250,${this.alpha * 0.4})`;
    ctx.beginPath();
    ctx.arc(screenX, screenY, this.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

const snowParticles: SnowParticle[] = [];
const snowCount = isMobileDevice ? 100 : 500;
for (let i = 0; i < snowCount; i++) {
  snowParticles.push(new SnowParticle(Math.random() * height));
}

const meltPoolSize = isMobileDevice ? 25 : 100;
const meltPool: MeltParticle[] = [];
for (let i = 0; i < meltPoolSize; i++) {
  meltPool.push(new MeltParticle());
}

const splashPoolSize = isMobileDevice ? 25 : 100;
const splashPool: SplashParticle[] = [];
for (let i = 0; i < splashPoolSize; i++) {
  splashPool.push(new SplashParticle());
}

// ---- Lightning ----
// A strike lights the world in strokes (storm.ts flashPulses): the overlay is screen-blended, so it brightens what is under
// it rather than washing it out, and its light comes from where the strike is. Far flashes, with no bolt, light the clouds
// now and then between the server's strikes, and their thunder comes later and quieter.

let lightningOverlay: HTMLDivElement | null = null;
let flashStrokes: FlashPulse[] = [];
let flashUntil = 0;
let flashFrom = { x: 0.5, y: 0, far: false };

/** The flash that lights the world now, as its overlay shows it; null when there is none. For where WebGL lights the world. */
export function skyFlash(now: number): { level: number; x: number; y: number; far: boolean } | null {
  const level = flashStrokes.length && now <= flashUntil ? Math.min(1, flashLevel(flashStrokes, now)) * FLASH_MAX : 0;
  return level > 0 ? { level, ...flashFrom } : null;
}

/** How bright a flash right overhead is (the overlay's opacity at a full stroke); far ones are dimmer. */
const FLASH_MAX = 0.55;

interface LightningBolt {
  worldX: number;
  worldY: number;
  alpha: number;
  age: number;
  segments: Array<{ x: number; y: number }>;
}

const activeBolts: LightningBolt[] = [];

function ensureLightningOverlay(): HTMLDivElement {
  if (!lightningOverlay) {
    lightningOverlay = document.createElement('div');
    lightningOverlay.id = 'lightning-flash';
    lightningOverlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:#b8ccff;mix-blend-mode:screen;z-index:51;pointer-events:none;opacity:0;';
    document.body.appendChild(lightningOverlay);
  }
  return lightningOverlay;
}

/** Lights a flash from (`fx`, `fy`), fractions of the screen (outside 0 to 1 when off it), `strength` 0 to 1. */
function triggerLightning(strength: number, far: boolean, fx: number, fy: number, at: number = performance.now()) {
  // Epilepsy mode (Settings): no flash at all
  if (epilepsyMode()) return;
  // (WebGL lights the world with it itself: skylight.ts)
  const overlay = worldContext() ? null : ensureLightningOverlay();
  const x = (fx * 100).toFixed(1), y = (fy * 100).toFixed(1);
  if (overlay) overlay.style.background = far
    ? `radial-gradient(ellipse 140% 120% at ${x}% ${y}%, #9fb4f0 0%, #4f5f8f 60%, #20283f 100%)`
    : `radial-gradient(ellipse 120% 120% at ${x}% ${y}%, #f2f6ff 0%, #b8ccff 40%, #6a7fb8 100%)`;
  flashFrom = { x: fx, y: fy, far };
  const now = performance.now();
  // a flash still going on keeps its strokes: the new ones are added
  flashStrokes = flashStrokes.filter((p) => now < p.at + p.decay * 5).concat(flashPulses(at, strength, far));
  flashUntil = flashEnd(flashStrokes);
}

function updateLightning(deltaTime: number) {
  const now = performance.now();
  if (lightningOverlay && flashStrokes.length) {
    if (now > flashUntil) {
      flashStrokes = [];
      lightningOverlay.style.opacity = '0';
    } else {
      lightningOverlay.style.opacity = (Math.min(1, flashLevel(flashStrokes, now)) * FLASH_MAX).toFixed(3);
    }
  }
  for (let i = activeBolts.length - 1; i >= 0; i--) {
    const bolt = activeBolts[i];
    bolt.age += deltaTime;
    bolt.alpha -= deltaTime * 0.06;
    if (bolt.alpha <= 0) activeBolts.splice(i, 1);
  }
}

function generateBoltSegments(x: number, y: number): Array<{ x: number; y: number }> {
  const segments: Array<{ x: number; y: number }> = [];
  const boltLength = 250 + Math.random() * 200;
  const numSegments = 8 + Math.floor(Math.random() * 6);
  const stepY = boltLength / numSegments;

  let cx = x;
  let cy = y - boltLength;
  segments.push({ x: cx, y: cy });

  for (let i = 1; i < numSegments; i++) {
    cx += (Math.random() - 0.5) * 60;
    cy += stepY;
    segments.push({ x: cx, y: cy });
  }

  segments.push({ x: cx + (Math.random() - 0.5) * 20, y: y });
  return segments;
}

/** How strong a strike `distance` world px from the player looks, 0.4 (far off) to 1 (right here). */
function strikeStrength(distance: number): number {
  return 1 - 0.6 * Math.min(1, distance / THUNDER_FAR);
}

/** Where a world point is on the screen, as fractions of it. */
function screenFraction(worldX: number, worldY: number): { fx: number; fy: number } {
  const zoom = worldZoom();
  const vw = window.innerWidth, vh = window.visualViewport?.height || window.innerHeight;
  const cameraX = cameraOffsetX + width / 2, cameraY = cameraOffsetY + height / 2;
  return { fx: ((worldX - cameraX) * zoom + vw / 2) / vw, fy: ((worldY - cameraY) * zoom + vh / 2) / vh };
}

const THUNDER_FALLBACK = 4;
/** performance.now() until which the last near thunder plays: no strike before then. */
let thunderUntil = 0;
/** performance.now() until which a far flash's thunder plays: no other far thunder before then. */
let farThunderUntil = 0;
/** The weather last asked for (updateWeatherSound): thunder due after the storm has gone is not played. */
let currentType: string | null = null;
let currentData: any = null;

/** Plays one of the weather's thunders after `delay` s at `volume` of its own; returns how long until it ends (ms from now). */
function playThunder(delay: number, volume: number): number {
  // any of the weather's thunders: they have no range (USER REQUEST 2026-10-21)
  const heard = thundersOf(currentData);
  const thunder = heard.length ? heard[Math.floor(Math.random() * heard.length)] : null;
  if (thunder) setTimeout(() => { if (currentType === "thunderstorm") playEffect(thunder.name, { track: "weather", volume: thunder.volume * volume }); }, delay * 1000);
  return (delay + ((thunder && soundLength(thunder.name)) ?? THUNDER_FALLBACK)) * 1000;
}

/** A strike is for one map (`map`, the packet's): one for another map, or come when no storm is shown here, is let go. */
function addLightningStrike(worldX: number, worldY: number, map?: string) {
  const here = String((window as any).mapData?.name ?? "").replace(".json", "");
  if (currentType !== "thunderstorm" || (map && here && map.replace(".json", "") !== here)) return;
  const now = performance.now();
  if (now < thunderUntil) return;
  // the farther the strike, the dimmer its flash and the later and quieter its thunder
  const distance = Math.hypot(worldX - focusX, worldY - focusY);
  const { delay, volume } = thunderFor(distance);
  thunderUntil = now + playThunder(delay, volume);
  strikeNow(worldX, worldY, strikeStrength(distance));
}

function strikeNow(worldX: number, worldY: number, strength: number) {
  activeBolts.push({ worldX, worldY, alpha: 1, age: 0, segments: generateBoltSegments(worldX, worldY) });
  // the light comes from above the strike, where the cloud lights up
  const { fx, fy } = screenFraction(worldX, worldY - 200);
  triggerLightning(strength, false, fx, fy);
}

/** performance.now() of the next far flash (0: none due yet). */
let nextFarFlash = 0;

/** Lights far flashes now and then while a thunderstorm shows, each from a random side of the sky. */
function updateFarLightning(storm: boolean) {
  const now = performance.now();
  if (!storm) { nextFarFlash = 0; return; }
  if (!nextFarFlash) { nextFarFlash = now + 4000 + Math.random() * 8000; return; }
  if (now < nextFarFlash) return;
  nextFarFlash = now + 6000 + Math.random() * 14000;
  if (now < flashUntil) return; // a strike is lighting the sky already
  // (in Epilepsy mode only its far thunder is heard: triggerLightning shows no flash)
  // mostly from above and the sides: the sky, not the ground
  const angle = Math.PI * (1.05 + Math.random() * 0.9);
  const fx = 0.5 + Math.cos(angle) * 0.95, fy = 0.5 + Math.sin(angle) * 0.85;
  triggerLightning(0.3 + Math.random() * 0.25, true, fx, fy);
  if (now >= Math.max(thunderUntil, farThunderUntil)) {
    const { delay } = thunderFor(THUNDER_FAR + Math.random() * 2500);
    farThunderUntil = now + playThunder(delay, 0.3 + Math.random() * 0.15);
  }
}

function drawBolts(ctx: CanvasRenderingContext2D) {
  if (activeBolts.length === 0) return;

  for (const bolt of activeBolts) {
    const STRIKE_DURATION = 0.2;
    const progress = Math.min(bolt.age / STRIKE_DURATION, 1);
    const easedProgress = 1 - Math.pow(1 - progress, 3);

    const maxIdx = bolt.segments.length - 1;
    const visibleIdx = easedProgress * maxIdx;
    const floorIdx = Math.floor(visibleIdx);
    const frac = visibleIdx - floorIdx;

    // from the world to the canvas: the bolt keeps its size, over the spot it strikes at any zoom
    const { fx, fy } = screenFraction(bolt.worldX, bolt.worldY);
    const toX = fx * window.innerWidth + buffer - bolt.worldX;
    const toY = fy * (window.visualViewport?.height || window.innerHeight) + buffer - bolt.worldY;

    ctx.save();
    // (Epilepsy mode: the bolt is dimmer)
    ctx.globalAlpha = bolt.alpha * (epilepsyMode() ? 0.5 : 1);

    ctx.strokeStyle = '#aaccff';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(bolt.segments[0].x + toX, bolt.segments[0].y + toY);
    for (let i = 1; i <= floorIdx; i++) {
      ctx.lineTo(bolt.segments[i].x + toX, bolt.segments[i].y + toY);
    }
    if (frac > 0 && floorIdx < maxIdx) {
      const seg = bolt.segments[floorIdx];
      const next = bolt.segments[floorIdx + 1];
      ctx.lineTo(
        (seg.x + (next.x - seg.x) * frac) + toX,
        (seg.y + (next.y - seg.y) * frac) + toY
      );
    }
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.moveTo(bolt.segments[0].x + toX, bolt.segments[0].y + toY);
    for (let i = 1; i <= floorIdx; i++) {
      ctx.lineTo(bolt.segments[i].x + toX, bolt.segments[i].y + toY);
    }
    if (frac > 0 && floorIdx < maxIdx) {
      const seg = bolt.segments[floorIdx];
      const next = bolt.segments[floorIdx + 1];
      ctx.lineTo(
        (seg.x + (next.x - seg.x) * frac) + toX,
        (seg.y + (next.y - seg.y) * frac) + toY
      );
    }
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.restore();
  }
}

// ---- Clouds ----
// By day the clouds' shadows drift over the ground (cloudshadows.ts), as many as the sky has clouds. A thunderstorm's sky
// opens and closes a little with its squalls, and a squall deepens the gloom.

/** How much of the storm's gloom shows, 0 to 1: it comes and goes over a few seconds as the storm does. */
let stormShown = 0;

/** Draws the gloom of a thunderstorm's squalls, in world px (the canvas scaled to the zoom). */
function drawSquallGloom(ctx: CanvasRenderingContext2D, deltaMs: number, storm: boolean, swell: number, viewWidth: number, viewHeight: number) {
  stormShown += ((storm ? 1 : 0) - stormShown) * Math.min(1, deltaMs / 2500);
  if (stormShown < 0.01) return;
  ctx.save();
  ctx.globalAlpha = stormShown * swell * 0.04;
  ctx.fillStyle = '#080a16';
  ctx.fillRect(0, 0, viewWidth, viewHeight);
  ctx.restore();
}

/** Draws the weather for this frame: on its own canvas, or where WebGL draws the world on that, over what is there. */
function weather(type: string, weatherData?: any): void {
  const world = worldContext();
  if (!world) { if (weatherCtx) drawWeather(weatherCtx, type, weatherData); return; }
  const on = world as unknown as CanvasRenderingContext2D, dpr = world.canvas.width / window.innerWidth;
  // (it goes by where the camera is, not by whole pixels)
  world.still(() => {
    on.save();
    on.setTransform(1, 0, 0, 1, 0, 0);
    on.globalCompositeOperation = "multiply";
    for (const { color, strength } of stormTints()) {
      on.globalAlpha = strength;
      on.fillStyle = color;
      on.fillRect(0, 0, world.canvas.width, world.canvas.height);
    }
    on.globalCompositeOperation = "source-over";
    on.globalAlpha = 1;
    on.imageSmoothingEnabled = true;
    on.setTransform(dpr, 0, 0, dpr, -buffer * dpr, -buffer * dpr);
    drawWeather(on, type, weatherData);
    on.restore();
  });
}

function drawWeather(weatherCtx: CanvasRenderingContext2D, type: string, weatherData?: any): void {

  const currentTime = performance.now();
  const deltaMs = currentTime - lastFrameTime;
  lastFrameTime = currentTime;

  const deltaTime = deltaMs / FRAME_TIME;

  windBurst.update(deltaMs);

  const baseWindSpeed = weatherData?.wind_speed || 0;
  const windSpeed = calculateWindSpeed(baseWindSpeed, windBurst.getIntensity());
  const windDirection = weatherData?.wind_direction || null;

  if (!worldContext()) clearLayer(weatherCtx);

  updateLightning(deltaTime);

  const zoom = worldZoom();
  const viewWidth = width / zoom, viewHeight = height / zoom;
  const viewX = cameraOffsetX + (width - viewWidth) / 2, viewY = cameraOffsetY + (height - viewHeight) / 2;

  // A thunderstorm comes in squalls: the rain, the cloud shadows and the gloom swell and ease together.
  const storm = type === "thunderstorm";
  const swell = stormSwell(currentTime / 1000);
  updateFarLightning(storm);
  weatherCtx.save();
  weatherCtx.scale(zoom, zoom);
  drawCloudShadows(weatherCtx, {
    deltaMs, daylight: getDaylight(), mph: Number(baseWindSpeed) || 0, windDirection, viewX, viewY, viewWidth, viewHeight,
    // (a storm's sky breaks a little in its lulls)
    cover: Math.min(1, cloudCoverOf(type, weatherData) - (storm ? 0.12 * (1 - swell) : 0)),
  });
  drawSquallGloom(weatherCtx, deltaMs, storm, swell, viewWidth, viewHeight);
  weatherCtx.restore();

  // What falls is rain, or snow when the weather is "snowy" or it is freezing; how much is the weather's precipitation.
  const wet = type === "rainy" || type === "thunderstorm";
  const freezing = Number(weatherData?.temperature ?? NaN) < FREEZING;
  const share = fallShare(weatherData);

  const ease = 1 - Math.exp(-Math.max(0, deltaMs) / FALL_EASE_MS);
  rainShown += ((wet && !freezing ? rainUnderBlizzard(share, blizzardShown) : 0) - rainShown) * ease;
  snowShown += ((type === "snowy" || (wet && freezing) ? share : 0) - snowShown) * ease;

  // What is in the air stays over the ground as the camera moves.
  if (movedX !== 0 || movedY !== 0) {
    if (rainShown > 0.005) for (const p of rainParticles) p.shift(movedX, movedY);
    if (snowShown > 0.005) for (const p of snowParticles) p.shift(movedX, movedY);
    movedX = movedY = 0;
  }

  // (while one turns into the other, both fall)
  if (rainShown > 0.005) {
    const count = Math.round(rainParticles.length * Math.min(1, rainShown * rainSurge(type, swell)));
    for (let i = 0; i < count; i++) {
      const p = rainParticles[i];
      p.update(deltaTime, windSpeed, windDirection);
      p.draw(weatherCtx);
    }

    for (const s of splashPool) {
      s.update(deltaTime);
      s.draw(weatherCtx);
    }
  }
  if (snowShown > 0.005) {
    const count = Math.round(snowParticles.length * snowShown);
    for (let i = 0; i < count; i++) {
      const p = snowParticles[i];
      p.update(deltaTime, windSpeed, windDirection);
      p.draw(weatherCtx);
    }

    for (const m of meltPool) {
      m.update(deltaTime);
      m.draw(weatherCtx);
    }
  }

  if (storm) drawBolts(weatherCtx);

  weatherCtx.save();
  weatherCtx.scale(zoom, zoom);

  drawFog(weatherCtx, {
    wanted: type === "fog", deltaMs, humidity: weatherData?.humidity, baseWind: Number(baseWindSpeed) || 0, windDirection,
    cameraX: viewX, cameraY: viewY, width: viewWidth, height: viewHeight,
  });

  const sandstorm = drawSandstorm(weatherCtx, {
    // (a tornado's storm also blows one: the server marks its values, as it tells it as a thunderstorm)
    wanted: type === "sandstorm" || weatherData?.sandstorm === true, own: type === "sandstorm", deltaMs, baseWind: Number(baseWindSpeed) || 0, gust: windBurst.getIntensity(), windDirection,
    cameraX: viewX, cameraY: viewY, width: viewWidth, height: viewHeight, focusX, focusY,
  });

  const blizzard = drawBlizzard(weatherCtx, {
    wanted: type === "blizzard" || weatherData?.blizzard === true, own: type === "blizzard", deltaMs, baseWind: Number(baseWindSpeed) || 0, gust: windBurst.getIntensity(), windDirection,
    fall: Math.min(1, Math.max(0, Number(weatherData?.precipitation) || 0) / 100),
    cameraX: viewX, cameraY: viewY, width: viewWidth, height: viewHeight, focusX, focusY,
  });
  blizzardShown = blizzard;

  // The streaks gust on their own slow, uneven curve (windGust), which the wind sound follows too.
  windStreaks(weatherCtx, deltaMs, (Number(baseWindSpeed) || 0) * (1 - Math.max(sandstorm, blizzard)), windGust(currentTime / 1000), windDirection, viewX, viewY, viewWidth, viewHeight, buffer / zoom);
  weatherCtx.restore();
}

const RAIN_QUIET = 0.45;
/** How much it rains, 0 (none) to 1 (the full amount). */
function rainAmount(type: string | null, weatherData?: any): number {
  // While the weather is drawn, the rain heard is the rain seen, coming and going with it.
  if (performance.now() - lastFrameTime <= 250) return Math.min(1, rainShown * rainSurge(type, stormSwell(performance.now() / 1000)));
  if (type !== "rainy" && type !== "thunderstorm") return 0;
  if (Number(weatherData?.temperature ?? NaN) < FREEZING) return 0;
  // (the weather not drawn for a while, in a house or between maps: no blizzard shows either)
  return Math.min(1, fallShare(weatherData) * rainSurge(type, stormSwell(performance.now() / 1000)));
}

/** How much more or less it rains in a thunderstorm's squalls and lulls than its precipitation says: 0.7 to 1.2. */
function rainSurge(type: string | null, swell: number): number {
  return type === "thunderstorm" ? 0.7 + 0.5 * swell : 1;
}
const WIND_FULL = 40, WIND_CURVE = 1, PITCH_LOW = 0.85, PITCH_HIGH = 1.15, WIND_GLIDE = 0.35;
const WIND_DIRECTIONS = ["left", "right", "up", "down"];
/** How fast the wind blows now with its gust (the same gust the wind streaks show), mph: 0 when it has no direction. */
function windSpeed(type: string | null, weatherData?: any): number {
  if (!type) return 0;
  const direction = String(weatherData?.wind_direction ?? "").trim().toLowerCase();
  if (!WIND_DIRECTIONS.includes(direction)) return 0;
  return Math.max(0, calculateWindSpeed(Number(weatherData?.wind_speed) || 0, windGust(performance.now() / 1000)));
}
type SoundKind = "rain" | "wind";
interface WeatherSoundEntry { name: string; from: number; to: number; volume: number }

/** The weather's sounds of one kind, as sent; what is not a sound is left out. */
function soundsOf(weatherData: any, kind: SoundKind): WeatherSoundEntry[] {
  const list = weatherData?.sounds?.[kind];
  if (!Array.isArray(list)) return [];
  return list
    .map((s: any) => ({ name: String(s?.name ?? "").trim(), from: Number(s?.from), to: Number(s?.to), volume: Number(s?.volume ?? 1) }))
    .filter((s: WeatherSoundEntry) => s.name && Number.isFinite(s.from) && Number.isFinite(s.to) && s.to >= s.from)
    .map((s: WeatherSoundEntry) => ({ ...s, volume: Number.isFinite(s.volume) ? Math.min(1, Math.max(0, s.volume)) : 1 }));
}

function thundersOf(weatherData: any): Array<{ name: string; volume: number }> {
  const list = weatherData?.sounds?.thunder;
  if (!Array.isArray(list)) return [];
  return list
    .map((s: any) => ({ name: String(s?.name ?? "").trim(), volume: Number(s?.volume ?? 1) }))
    .filter((s: { name: string }) => s.name)
    .map((s: { name: string; volume: number }) => ({ ...s, volume: Number.isFinite(s.volume) ? Math.min(1, Math.max(0, s.volume)) : 1 }));
}

let pickedFor: any = null;
const picked = new Map<string, string>();
const sounding: Record<"rain" | "wind", Set<string>> = { rain: new Set(), wind: new Set() };

function rangeShares(ranges: Array<{ from: number; to: number }>, x: number): number[] {
  const shares = ranges.map((r, i) => {
    if (x < r.from || x > r.to) return 0;
    // the end of the overlap with a range that started below this one and ends inside it
    let fadeInEnd = r.from;
    // the start of the overlap with a range that starts inside this one and ends above it
    let fadeOutStart = r.to;
    ranges.forEach((o, j) => {
      if (j === i) return;
      if (o.from < r.from && o.to > r.from && o.to < r.to) fadeInEnd = Math.max(fadeInEnd, o.to);
      if (o.from > r.from && o.from < r.to && o.to > r.to) fadeOutStart = Math.min(fadeOutStart, o.from);
    });
    const fadeIn = fadeInEnd > r.from ? Math.sin((Math.min(1, (x - r.from) / (fadeInEnd - r.from)) * Math.PI) / 2) : 1;
    const fadeOut = fadeOutStart < r.to ? Math.cos((Math.max(0, (x - fadeOutStart) / (r.to - fadeOutStart)) * Math.PI) / 2) : 1;
    return fadeIn * fadeOut;
  });
  const power = shares.reduce((sum, s) => sum + s * s, 0);
  return power > 1 ? shares.map((s) => s / Math.sqrt(power)) : shares;
}

function playLoops(kind: "rain" | "wind", weatherData: any, x: number, level: number, opts: { even?: boolean; rate?: number; glide?: number } = {}): void {
  const byRange = new Map<string, WeatherSoundEntry[]>();
  for (const s of soundsOf(weatherData, kind)) {
    const range = `${s.from}|${s.to}`;
    byRange.set(range, [...(byRange.get(range) ?? []), s]);
  }
  const ranges = [...byRange.entries()].map(([range, variants]) => {
    const key = `${kind}|${range}|${variants.map((v) => v.name).join(",")}`;
    let name = picked.get(key);
    if (!name || !variants.some((v) => v.name === name)) picked.set(key, name = variants[Math.floor(Math.random() * variants.length)].name);
    return variants.find((v) => v.name === name)!;
  });
  const shares = level > 0 ? rangeShares(ranges, x) : ranges.map(() => 0);
  const now = new Set<string>();
  ranges.forEach((s, i) => {
    const key = `weather ${kind}:${s.name}`;
    now.add(key);
    setWeatherSound(s.name, level * shares[i] * s.volume, { ...opts, key });
  });
  for (const key of sounding[kind]) if (!now.has(key)) setWeatherSound(key.slice(key.indexOf(":") + 1), 0, { ...opts, key });
  for (const key of now) sounding[kind].add(key);
}

/** Called every frame (renderer.ts updateCamera), with the map's weather or null. */
function updateWeatherSound(type: string | null, weatherData?: any): void {
  currentType = type;
  currentData = weatherData ?? null;
  if (pickedFor !== currentData) {
    pickedFor = currentData;
    picked.clear();
  }
  if (type === "thunderstorm") for (const s of thundersOf(weatherData)) void loadEffect(s.name);

  const amount = rainAmount(type, weatherData);
  playLoops("rain", weatherData, amount * 100, amount > 0 ? RAIN_QUIET + (1 - RAIN_QUIET) * amount : 0);

  const speed = windSpeed(type, weatherData);
  const windLevel = speed > 0 ? Math.pow(Math.min(1, speed / WIND_FULL), WIND_CURVE) : 0;
  const rate = PITCH_LOW + (PITCH_HIGH - PITCH_LOW) * Math.min(1, speed / WIND_FULL);
  playLoops("wind", weatherData, speed, windLevel, { even: true, rate, glide: WIND_GLIDE });
}

/** `playerX`, `playerY`: where the player is, in world px (the camera when not given: the map editor's view). */
function updateWeatherCanvas(cameraX: number, cameraY: number, playerX: number = cameraX, playerY: number = cameraY): void {
  focusX = playerX;
  focusY = playerY;

  const halfViewportWidth = (window.innerWidth / 2);
  const halfViewportHeight = ((window.visualViewport?.height || window.innerHeight) / 2);

  const offsetX = cameraX - halfViewportWidth - buffer;
  const offsetY = cameraY - halfViewportHeight - buffer;
  const shift = cameraShift(offsetX - cameraOffsetX, offsetY - cameraOffsetY, worldZoom(), Math.min(width, height) / 2);
  groundX += shift.x;
  groundY += shift.y;
  movedX += shift.x;
  movedY += shift.y;
  cameraOffsetX = offsetX;
  cameraOffsetY = offsetY;
}

export { weather, updateWeatherCanvas, addLightningStrike, updateWeatherSound };

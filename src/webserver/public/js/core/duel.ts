// Client-side duel state and UI: countdown overlay, the duel's ground and flag, the give-up button, result banner.
// What it says is worked out in duellogic.ts.

import Cache from "./cache.js";
import { cachedPlayerId, sendRequest } from "./socket.js";
import { showNotification } from "./notifications.js";
import { alreadyShown, countdownText, duelOutcome, duelResultText, duelStateOf, endIsNews, opponentName } from "./duellogic.ts";

const cache = Cache.getInstance();

let countdownInterval: ReturnType<typeof setInterval> | null = null;
let countdownOverlay: HTMLDivElement | null = null;
let resultBanner: HTMLDivElement | null = null;
let resultTimer: ReturnType<typeof setTimeout> | null = null;
let forfeitButton: HTMLButtonElement | null = null;
/** Preloaded center marker image (when configured via game settings). */
let markerImage: HTMLImageElement | null = null;

function selfId(): string {
  return cachedPlayerId ?? "";
}

function div(className: string, text?: string): HTMLDivElement {
  const el = document.createElement("div");
  el.className = className;
  // (names come from other players: they are text, never markup)
  if (text !== undefined) el.textContent = text;
  return el;
}

/** The countdown has begun: the duel's ground and flag are drawn from now on, and nothing is fought until it is over. */
export function startDuelCountdown(data: any): void {
  // Another server node took the player over in the middle of their duel, and tells them of it again: it is on the
  // screen already, with its countdown running by this page's own clock.
  if (alreadyShown(data, cache.duel)) return;
  cache.duel = duelStateOf(data);
  cache.inDuel = false;

  // Preload custom marker image if configured
  markerImage = null;
  if (cache.duel.centerMarker) {
    const img = new Image();
    img.onload = () => { markerImage = img; };
    img.src = cache.duel.centerMarker;
  }

  removeCountdownOverlay();
  removeResultBanner();

  showForfeitButton("Call off duel");
  // Told again of a duel whose countdown is over: there is nothing to count, DUEL_STARTED follows.
  if (!((Number(data.countdownSeconds) || 0) > 0)) return;

  const endsAt = performance.now() + (Number(data.countdownSeconds) || 0) * 1000;
  const left = () => (endsAt - performance.now()) / 1000;

  countdownOverlay = div("duel-countdown-overlay");
  countdownOverlay.id = "duel-countdown";
  countdownOverlay.appendChild(div("duel-countdown-title", `Duel vs ${opponentName(cache.duel, selfId())}`));
  const numberEl = div("duel-countdown-number", countdownText(left()));
  countdownOverlay.appendChild(numberEl);
  document.body.appendChild(countdownOverlay);

  // By the clock, not by counting ticks: a tab in the background does not fall behind.
  countdownInterval = setInterval(() => {
    const seconds = left();
    numberEl.textContent = countdownText(seconds);
    if (seconds <= 0) numberEl.classList.add("duel-countdown-go");
    // The server says when the duel begins (DUEL_STARTED); this only tidies up if that was lost.
    if (seconds < -2) removeCountdownOverlay();
  }, 100);
}

/** Countdown ended, duel is now active. */
export function onDuelStarted(_data: any): void {
  removeCountdownOverlay();
  if (!cache.duel) return;
  // (said once: a server node that takes the player over says again that it has begun)
  const begun = cache.inDuel;
  cache.inDuel = true;
  showForfeitButton("Give up duel");
  if (!begun) showNotification(`Duel started against ${opponentName(cache.duel, selfId())}!`, true);
}

/**
 * Takes the duel off the screen: its countdown, its button, its ground and flag. Also called when the duel is gone
 * without a word from the server: the connection was lost and the page logs in anew. A duel does not outlast that,
 * and the DUEL_ENDED that says so was sent to a connection that is no longer read. It does outlast a move to another
 * server node that keeps the player as they are (a resumed handoff): the duel stays on the screen, and the new node
 * says how it stands.
 */
export function clearDuel(): void {
  removeCountdownOverlay();
  removeForfeitButton();
  cache.inDuel = false;
  cache.duel = null;
  markerImage = null;
}

/** Duel ended — show result banner, clean up state. */
export function onDuelEnded(data: any): void {
  // A duel that ended while the player was between two server nodes is told by the new one. If the old one got its
  // word through first, or the page shows another duel by now, there is nothing to say.
  if (!endIsNews(data, cache.duel)) return;
  clearDuel();

  const outcome = duelOutcome(data, selfId());

  removeResultBanner();
  resultBanner = div(`duel-result-banner duel-result-${outcome === "won" ? "win" : outcome === "lost" ? "loss" : "none"}`);
  resultBanner.id = "duel-result";
  resultBanner.appendChild(div("duel-result-text", duelResultText(String(data?.reason ?? ""), outcome)));
  document.body.appendChild(resultBanner);

  // Auto-remove after 4 seconds
  resultTimer = setTimeout(() => removeResultBanner(), 4000);
}

/** The button that calls off a duel that counts down, or gives up one that has begun. */
function showForfeitButton(label: string): void {
  if (!forfeitButton) {
    forfeitButton = document.createElement("button");
    forfeitButton.id = "duel-forfeit";
    forfeitButton.className = "duel-forfeit-button";
    forfeitButton.type = "button";
    forfeitButton.addEventListener("click", () => {
      if (!cache.duel) return;
      sendRequest({ type: "DUEL_FORFEIT", data: null });
    });
    document.body.appendChild(forfeitButton);
  }
  forfeitButton.textContent = label;
}

function removeForfeitButton(): void {
  if (forfeitButton) {
    forfeitButton.remove();
    forfeitButton = null;
  }
}

function removeCountdownOverlay(): void {
  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  if (countdownOverlay) {
    countdownOverlay.remove();
    countdownOverlay = null;
  }
}

function removeResultBanner(): void {
  if (resultTimer) {
    clearTimeout(resultTimer);
    resultTimer = null;
  }
  if (resultBanner) {
    resultBanner.remove();
    resultBanner = null;
  }
}

/** The flag that stands at the center of a duel: a pole with its foot on the center, and a pennant that sways. */
function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, now: number): void {
  const height = 30, sway = Math.sin(now * 0.004) * 2;
  // Shadow at its foot
  ctx.beginPath();
  ctx.ellipse(x, y, 6, 2.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.fill();
  // Pole
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - height);
  ctx.strokeStyle = "rgba(70, 45, 20, 0.95)";
  ctx.lineWidth = 2;
  ctx.stroke();
  // Pennant
  ctx.beginPath();
  ctx.moveTo(x, y - height);
  ctx.lineTo(x + 16 + sway, y - height + 6);
  ctx.lineTo(x, y - height + 12);
  ctx.closePath();
  ctx.fillStyle = "rgba(220, 50, 40, 0.95)";
  ctx.fill();
  ctx.strokeStyle = "rgba(120, 20, 15, 0.95)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** The side of the picture of the lit ground, in px. */
const GROUND_ART_PX = 256;
let groundArt: HTMLCanvasElement | null = null;

/**
 * The light on a duel's ground, painted once. It is the same soft circle for every duel, whatever its size, so one
 * small picture is stretched over the ground each frame. It never changes, so the browser keeps it as it is; making
 * and filling the gradient anew each frame painted a circle up to 200 tiles across every time.
 */
function groundPicture(): HTMLCanvasElement {
  if (groundArt) return groundArt;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = GROUND_ART_PX;
  const art = canvas.getContext("2d")!;
  const r = GROUND_ART_PX / 2;
  const light = art.createRadialGradient(r, r, r * 0.2, r, r, r);
  light.addColorStop(0, "rgba(255, 220, 120, 0.05)");
  light.addColorStop(1, "rgba(255, 200, 50, 0.16)");
  art.beginPath();
  art.arc(r, r, r, 0, Math.PI * 2);
  art.fillStyle = light;
  art.fill();
  return (groundArt = canvas);
}

/** Draws the duel's ground (lit, with its edge) and the flag at its center, from the moment the countdown begins.
 *  Called each frame. Uses world coordinates (canvas transform already applied). */
export function drawDuelOverlay(ctx: CanvasRenderingContext2D): void {
  const duel = cache.duel;
  if (!duel) return;
  const { center, radiusPx } = duel;
  const now = performance.now();

  ctx.save();
  // The ground a duelist must stay on: shown only while leaving it loses the duel.
  if (duel.avoidance && radiusPx > 0) {
    const pulse = 0.5 + 0.2 * Math.sin(now * 0.003);
    // (stretched smoothly: the game draws its pixel art unsmoothed)
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(groundPicture(), center.x - radiusPx, center.y - radiusPx, radiusPx * 2, radiusPx * 2);
    // Only its edge changes from frame to frame: one stroked line that pulses. It is a plain line, not a dashed
    // one. A dashed circle of this size is cut into hundreds of pieces that the browser works out and paints by
    // itself and then hands to the graphics card as a picture, every frame; a plain one the graphics card draws.
    ctx.beginPath();
    ctx.arc(center.x, center.y, radiusPx, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 200, 50, ${pulse})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Center marker: a custom image if one is configured, otherwise the flag
  if (markerImage) {
    const w = markerImage.naturalWidth;
    const h = markerImage.naturalHeight;
    ctx.drawImage(markerImage, center.x - w / 2, center.y - h, w, h);
  } else {
    drawFlag(ctx, center.x, center.y, now);
  }
  ctx.restore();
}

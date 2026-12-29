// Client-side duel state and UI: countdown overlay, radius indicator, result banner.

import Cache from "./cache.js";
import { cachedPlayerId } from "./socket.js";
import { showNotification } from "./notifications.js";

const cache = Cache.getInstance();

let countdownInterval: ReturnType<typeof setInterval> | null = null;
let countdownOverlay: HTMLDivElement | null = null;
let resultBanner: HTMLDivElement | null = null;
/** Preloaded center marker image (when configured via game settings). */
let markerImage: HTMLImageElement | null = null;

function selfId(): string {
  return cachedPlayerId ?? "";
}

function opponentUsername(data: any): string {
  const self = selfId();
  return data.challengerId === self ? data.acceptorUsername : data.challengerUsername;
}

/** Show "5... 4... 3... 2... 1... DUEL!" countdown overlay. */
export function startDuelCountdown(data: any): void {
  // Store duel state
  cache.duel = {
    duelId: data.duelId,
    center: data.center,
    radiusPx: data.radiusPx,
    challengerId: data.challengerId,
    acceptorId: data.acceptorId,
    challengerUsername: data.challengerUsername,
    acceptorUsername: data.acceptorUsername,
    centerMarker: data.centerMarker,
  };

  // Preload custom marker image if configured
  markerImage = null;
  if (data.centerMarker) {
    const img = new Image();
    img.src = data.centerMarker;
    img.onload = () => { markerImage = img; };
  }

  // Remove any existing overlay
  removeCountdownOverlay();
  removeResultBanner();

  const opponent = opponentUsername(data);
  let remaining = data.countdownSeconds;

  countdownOverlay = document.createElement("div");
  countdownOverlay.id = "duel-countdown";
  countdownOverlay.className = "duel-countdown-overlay";
  countdownOverlay.innerHTML = `
    <div class="duel-countdown-title">Duel vs ${opponent}</div>
    <div class="duel-countdown-number">${remaining}</div>
  `;
  document.body.appendChild(countdownOverlay);

  const numberEl = countdownOverlay.querySelector(".duel-countdown-number") as HTMLDivElement;

  countdownInterval = setInterval(() => {
    remaining--;
    if (remaining > 0) {
      if (numberEl) numberEl.textContent = String(remaining);
    } else if (remaining === 0) {
      if (numberEl) {
        numberEl.textContent = "DUEL!";
        numberEl.classList.add("duel-countdown-go");
      }
    } else {
      removeCountdownOverlay();
    }
  }, 1000);
}

/** Countdown ended, duel is now active. */
export function onDuelStarted(data: any): void {
  removeCountdownOverlay();
  cache.inDuel = true;

  // Show brief notification
  const opponent = cache.duel ? opponentUsername(cache.duel) : "opponent";
  showNotification(`Duel started against ${opponent}!`, true);
}

/** Duel ended — show result banner, clean up state. */
export function onDuelEnded(data: any): void {
  removeCountdownOverlay();
  cache.inDuel = false;
  cache.duel = null;
  markerImage = null;

  const self = selfId();
  const isWinner = data.winnerId === self;

  const reasonText: Record<string, string> = {
    defeat: isWinner ? "You defeated your opponent!" : "You were defeated!",
    left_radius: isWinner ? "Your opponent left the duel area." : "You left the duel area.",
    no_action: isWinner ? "Your opponent was inactive." : "You were inactive.",
    disconnect: isWinner ? "Your opponent disconnected." : "You disconnected.",
    cancelled: "The duel was cancelled.",
  };

  const message = reasonText[data.reason] || (isWinner ? "You won the duel!" : "You lost the duel.");

  // Remove any existing banner
  removeResultBanner();

  resultBanner = document.createElement("div");
  resultBanner.id = "duel-result";
  resultBanner.className = `duel-result-banner ${isWinner ? "duel-result-win" : "duel-result-loss"}`;
  resultBanner.innerHTML = `<div class="duel-result-text">${message}</div>`;
  document.body.appendChild(resultBanner);

  // Auto-remove after 4 seconds
  setTimeout(() => removeResultBanner(), 4000);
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
  if (resultBanner) {
    resultBanner.remove();
    resultBanner = null;
  }
}

/** Draw duel radius indicator and center marker on the game canvas.
 *  Called each frame while in duel. Uses world coordinates (canvas transform already applied). */
export function drawDuelOverlay(ctx: CanvasRenderingContext2D): void {
  if (!cache.inDuel || !cache.duel) return;
  const { center, radiusPx } = cache.duel;
  const now = performance.now();

  // Dashed radius circle with gentle pulse
  const pulse = 0.3 + 0.15 * Math.sin(now * 0.003);
  ctx.save();
  ctx.beginPath();
  ctx.arc(center.x, center.y, radiusPx, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(255, 200, 50, ${pulse})`;
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center marker: custom image if configured, otherwise default diamond
  if (markerImage) {
    const w = markerImage.naturalWidth;
    const h = markerImage.naturalHeight;
    ctx.drawImage(markerImage, center.x - w / 2, center.y - h, w, h);
  } else {
    ctx.beginPath();
    ctx.moveTo(center.x, center.y - 8);
    ctx.lineTo(center.x + 5, center.y);
    ctx.lineTo(center.x, center.y + 8);
    ctx.lineTo(center.x - 5, center.y);
    ctx.closePath();
    ctx.fillStyle = "rgba(255, 200, 50, 0.6)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 170, 30, 0.8)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

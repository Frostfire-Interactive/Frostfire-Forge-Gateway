import { inScreenPixels, speechSize } from "./namesize.js";
import { worldZoom } from "./worldzoom.js";
import {sendRequest, cachedPlayerId} from "./socket.js";
import { isSelfDead } from "./death.js";
import Cache from "./cache.js";
const cache = Cache.getInstance();
import encryptRsa from "./crypto.js";
import { chatInput } from "./ui.js";
import { clientToolOf } from "./stafftools.js";
const isCryptoSupported = typeof window?.crypto?.subtle === "object" && Object.keys(window.crypto.subtle).length !== 0;

let chatSendSeq = 0;

async function handleChatMessage(message: string) {
  // Corpses cannot talk. Ghost /s is filtered server-side (admins exempt).
  if (isSelfDead()) return;
  const mySeq = ++chatSendSeq;
  if (isCryptoSupported) {
    const chatDecryptionKey = sessionStorage.getItem("chatDecryptionKey");
    if (!chatDecryptionKey) return;
    const encryptedMessage = await encryptRsa(chatDecryptionKey, message || " ");
    sendRequest({
      type: "CHAT",
      data: { message: encryptedMessage, mode: "decrypt" }
    });
  } else {
    sendRequest({
      type: "CHAT",
      data: { message: message || " ", mode: null }
    });
  }

  setTimeout(() => {
    if (chatSendSeq !== mySeq) return;
    const currentPlayer = Array.from(cache.players).find(player => player.id === cachedPlayerId);
    if (currentPlayer?.chat) {
      sendRequest({ type: "CHAT", data: null });
    }
  }, 7000 + message.length * 35);
}

async function handleCommand(message: string) {
  if (clientToolOf(message) === "item_preview") {
    (await import("./itempreview.js")).default.toggle();
    return;
  }
  const command = message.substring(1);
  if (isCryptoSupported) {
    const chatDecryptionKey = sessionStorage.getItem("chatDecryptionKey");
    if (!chatDecryptionKey) return;
    const encryptedMessage = await encryptRsa(chatDecryptionKey, command || " ");
    sendRequest({
      type: "COMMAND",
      data: { command: encryptedMessage, mode: "decrypt" }
    });
  } else {
    sendRequest({
      type: "COMMAND",
      data: { command: command || " ", }
    });
  }
}

function getLines(ctx: any, text: string, maxWidth: number) {
  const words = text.split(" ");
  const lines = [];
  let currentLine = words[0];

  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    const width = ctx.measureText(currentLine + " " + word).width;
    if (width < maxWidth) {
      currentLine += " " + word;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }
  lines.push(currentLine);
  return lines;
}

/** From `bottomY` up to the lowest line of what is said, in world pixels: right over the head at every zoom. */
const OVER_HEAD = 3;

/**
 * Words spoken over a head, as a player's chat and an NPC's speech both are: lines with a soft black shadow, each on a
 * faint dark strip, stacked upwards from above `bottomY`. Their size is in pixels of the screen, the same at every zoom.
 * They stand on whole pixels, as the name under the feet does (nameplatecache.ts): between two, the letters were drawn anew
 * at every step, each time a little differently, and trembled over a walking player.
 */
function drawSpeech(ctx: CanvasRenderingContext2D, text: string, x: number, bottomY: number, color = "white") {
  if (!text || text.trim() === "") return;
  const size = speechSize(), of14 = (n: number) => Math.round((size * n) / 14), line = of14(20), under = of14(3);
  inScreenPixels(ctx, x, bottomY - OVER_HEAD / worldZoom(), worldZoom(), () => {
    const at = ctx.getTransform();
    ctx.setTransform(at.a, at.b, at.c, at.d, Math.round(at.e + 1e-3), Math.round(at.f + 1e-3));
    ctx.textAlign = "center";
    ctx.shadowBlur = 1;
    ctx.shadowColor = "black";
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 1;
    ctx.font = `${size}px 'Comic Relief'`;
    let y = -under;
    for (const words of getLines(ctx, text, of14(500)).reverse()) {
      const width = 2 * Math.ceil(ctx.measureText(words).width / 2);
      ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
      ctx.fillRect(-width / 2 - 5, y - line + under, width + 10, line);
      ctx.fillStyle = color;
      ctx.fillText(words, 0, y);
      y -= line;
    }
  });
}

export { handleChatMessage, handleCommand, chatInput, getLines, drawSpeech };
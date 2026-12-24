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

/**
 * Words spoken over a head, as a player's chat and an NPC's speech both are: 14 px lines with a soft black shadow, each
 * on a faint dark strip, stacked upwards from `bottomY` 20 px apart.
 */
function drawSpeech(ctx: CanvasRenderingContext2D, text: string, x: number, bottomY: number, color = "white") {
  if (!text || text.trim() === "") return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.shadowBlur = 1;
  ctx.shadowColor = "black";
  ctx.shadowOffsetX = 1;
  ctx.shadowOffsetY = 1;
  ctx.font = "14px 'Comic Relief'";
  const lines = getLines(ctx, text, 500).reverse();
  let y = bottomY;
  for (const line of lines) {
    y -= 20;
    const width = ctx.measureText(line).width;
    ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
    ctx.fillRect(x - width / 2 - 5, y - 17, width + 10, 20);
    ctx.fillStyle = color;
    ctx.fillText(line, x, y);
  }
  ctx.restore();
}

export { handleChatMessage, handleCommand, chatInput, getLines, drawSpeech };
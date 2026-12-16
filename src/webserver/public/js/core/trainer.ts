import { sendRequest, cachedPlayerId } from "./socket.js";
import Cache from "./cache.js";
import { coinHtml } from "./coins.js";
import { itemFrame } from "./itemframe.js";
import { stopMovement } from "./input.js";
import { needsLine, skillBar } from "./professionparts.js";
import { offerRow, type TrainerOffer } from "./professionrules.js";

// The trainer window: the next rank of a trainer's profession and the recipes it teaches, each with its cost and all it
// asks for. The server checks every purchase, and answers one with the offers as they are after it.

const cache = Cache.getInstance();

interface Offers { npcId: number; name: string | null; profession: string; skill: number | null; cap: number; range: number; offers: TrainerOffer[] }

/** How much further (px) than the trainer's reach the player may walk before the window closes. */
const CLOSE_SLACK = 40;

let state: Offers | null = null;
let popup: HTMLDivElement | null = null;

/** The player's coins, counted in copper. */
function purse(): number {
  const me: any = Array.from(cache.players).find((player: any) => player.id === cachedPlayerId);
  const held = me?.currency ?? {};
  return (Number(held.gold) || 0) * 10000 + (Number(held.silver) || 0) * 100 + (Number(held.copper) || 0);
}

// Seen first, so the game's own Escape (the pause menu) is not opened under it.
function onKey(event: KeyboardEvent) {
  if (event.code !== "Escape" || !popup) return;
  event.stopPropagation();
  closeTrainer();
}

function row(offer: TrainerOffer): HTMLElement {
  const { can, note } = offerRow(offer, purse());
  const box = document.createElement("div");
  box.className = `craft-row${can ? "" : " craft-row-short"}`;
  const head = document.createElement("div");
  head.className = "craft-head";
  box.appendChild(head);
  const words = document.createElement("div");
  words.className = "profession-words";
  const name = document.createElement("span");
  name.className = "craft-name";
  name.innerText = offer.name;
  words.appendChild(name);
  const needs = needsLine(offer.needs);
  if (needs) words.appendChild(needs);
  if (note) {
    const said = document.createElement("span");
    said.className = "profession-note";
    said.innerText = note;
    words.appendChild(said);
  }
  head.append(itemFrame(offer.iconUrl, null, 32, offer.name), words);
  if (offer.state === "known") return box;
  const price = document.createElement("span");
  price.className = "craft-price";
  if (offer.cost > 0) price.innerHTML = coinHtml(offer.cost);
  else price.innerText = "Free";
  const learn = document.createElement("button");
  learn.type = "button";
  learn.className = "craft-button";
  learn.innerText = "Learn";
  learn.disabled = !can;
  learn.addEventListener("click", () => {
    learn.disabled = true;
    sendRequest({ type: "TRAINER_LEARN", data: { npcId: state!.npcId, kind: offer.kind, id: offer.id } });
  });
  head.append(price, learn);
  return box;
}

function render() {
  if (!state || !popup) return;
  (popup.querySelector("h2") as HTMLElement).innerText = state.name || `${state.profession} trainer`;
  const { profession, skill, cap } = state;
  const mine = popup.querySelector(".profession-mine") as HTMLElement;
  if (skill === null) mine.innerText = `You do not have ${profession} yet.`;
  else mine.replaceChildren(skillBar({ skill, cap }, profession));
  const list = popup.querySelector(".craft-list") as HTMLElement;
  const scrolled = list.scrollTop;
  if (state.offers.length > 0) list.replaceChildren(...state.offers.map(row));
  else {
    const none = document.createElement("p");
    none.className = "craft-none";
    none.innerText = "There is nothing more to learn here.";
    list.replaceChildren(none);
  }
  list.scrollTop = scrolled;
}

/** What a trainer teaches the player now (TRAINER_OFFERS): opens the window the first time. */
export function showTrainer(data: Offers) {
  if (!data || !Array.isArray(data.offers)) return;
  state = data;
  if (!popup) {
    popup = document.createElement("div");
    popup.id = "trainer-window";
    popup.className = "ui";
    popup.setAttribute("role", "dialog");
    popup.setAttribute("aria-label", "Trainer");
    const mine = document.createElement("div");
    mine.className = "profession-mine";
    const list = document.createElement("div");
    list.className = "craft-list";
    const buttons = document.createElement("div");
    buttons.className = "button-container";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "craft-button danger";
    close.innerText = "Close";
    close.addEventListener("click", closeTrainer);
    buttons.appendChild(close);
    popup.append(document.createElement("h2"), mine, list, buttons);
    popup.addEventListener("contextmenu", (event) => event.preventDefault());
    document.body.appendChild(popup);
    document.addEventListener("keydown", onKey, true);
    stopMovement();
  }
  render();
}

export function closeTrainer() {
  document.removeEventListener("keydown", onKey, true);
  popup?.remove();
  popup = null;
  state = null;
}

/** The player's coins changed while the window is open: what they can afford is shown again. */
export function refreshTrainer() {
  render();
}

// Walking away from the trainer closes the window. Out of its reach the server refuses anyway.
(window as any).updateTrainerProximity = (playerX: number, playerY: number) => {
  if (!state) return;
  const npc = (cache.npcs || []).find((held: any) => Number(held.id) === state!.npcId);
  if (!npc || npc.hidden) return closeTrainer();
  if (Math.hypot(playerX - Number(npc.position?.x), playerY - Number(npc.position?.y)) > state.range + CLOSE_SLACK) closeTrainer();
};

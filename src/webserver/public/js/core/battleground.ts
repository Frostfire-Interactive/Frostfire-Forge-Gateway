import Cache from "./cache.js";
import { cachedPlayerId, sendRequest } from "./socket.js";
import { battle, battlePins, flagAt, setBattle, setMates, sideColor, timeLeft, type BattlePlace } from "./battlestate.js";
import { showWarning } from "./bossareas.js";
import { button, element, groundPicture, heading, objectiveList, pageHead, reinforcementsOf, seal, type Details } from "./battleparts.js";
import { askAgain, battlePages, clockLine, firstShown, type BattleResult, type Held, type Shown } from "./battlepages.js";
import { count, hudNote, waitingFor, type ScoreRow } from "./battlescore.js";
import { clockText } from "./clocktext.js";
import { drawKeyBadge, PLAIN_BADGE } from "./keybadge.js";
import { drawGuard } from "./pressguard.js";
import { skillBar } from "./professionparts.js";
import { hideItemTooltip } from "./tooltip.js";
import { canvasDpr, worldToScreen, worldZoom } from "./worldzoom.js";

/** Battlegrounds (key H): the queue, the table of the battle in the same window while one is fought, the score at the top of the screen, and the flags. */

interface BattleStatus {
  queue: { waitedMs: number } | null;
  invite: { name: string; leftMs: number } | null;
  inBattle: boolean;
}
type Ground = Details & { levelMin: number; levelMax: number; minPlayers: number; waiting: number; running: number; locked: string | null };
interface BattleOffer {
  battlegrounds: Ground[]; party: number; canQueue: string | null; wins: number; losses: number; kills: number; deaths: number;
}

const NOTHING: BattleStatus = { queue: null, invite: null, inBattle: false };
let status = NOTHING;
let statusAt = 0;
let offer: BattleOffer | null = null;
let chosen: number | null = null;
let score: ScoreRow[] = [];
let result: BattleResult | null = null;
let details: Details | null = null;
let shown: Shown = firstShown();
let clock: ReturnType<typeof setInterval> | null = null;

const panel = () => document.getElementById("battle-container");
// ---- The window outside a battle, laid out as the professions window: the battlegrounds and the player's record on the left, the one picked on the right ----

const level = (one: Ground) => `Level ${one.levelMin === one.levelMax ? one.levelMin : `${one.levelMin} to ${one.levelMax}`}`;
function listPage(held: BattleOffer): HTMLElement {
  const list = element("div", "profession-list"), fought = held.wins + held.losses;
  list.append(heading("Battlegrounds"));
  for (const one of held.battlegrounds) {
    const row = button("", () => { chosen = one.id; render(); }, "profession-pick"), words = element("span", "profession-words");
    row.ariaPressed = String(one.id === chosen);
    words.append(element("span", "craft-name", one.name), element("span", "profession-note", one.running ? `${count(one.running, "battle", "battles")} under way` : level(one)));
    row.append(groundPicture(one, 34), words);
    list.append(row);
  }
  if (!held.battlegrounds.length) list.append(element("div", "profession-free", "There are no battlegrounds."));
  list.append(heading("Your record"));
  if (fought) {
    const row = element("div", "profession-words battle-record");
    row.append(element("span", "craft-name", `${count(held.wins, "victory", "victories")}, ${count(held.losses, "defeat", "defeats")}`), element("span", "profession-note", `${count(held.kills, "killing blow", "killing blows")}, ${count(held.deaths, "death", "deaths")}`));
    list.append(row);
  } else list.append(element("div", "profession-free", "No battles fought yet."));
  return list;
}


/** Where the player stands with the queue, in a line under the bar. */
function standingLine(held: BattleOffer, why: string | null): HTMLElement | null {
  const line = element("div", "profession-next");
  if (why) line.append(element("span", "battle-why", why));
  else if (status.queue) {
    const waited = element("span", "", clockText(status.queue.waitedMs + performance.now() - statusAt)), words = element("span", "", "Time in the queue: ");
    waited.id = "battle-waited";
    words.append(waited);
    line.append(words);
  } else if (status.invite) line.append(element("span", "", "Your battle is ready."));
  else if (held.party > 1) line.append(element("span", "", "Your party joins together."));
  else return null;
  return line;
}

/** The queue: one for all battlegrounds, of which chance picks one. */
function aboutQueue(held: BattleOffer, one: Ground): HTMLElement {
  const { queue, invite, inBattle } = status, box = element("div", "profession-about"), { waiting, needed } = waitingFor(held.battlegrounds);
  const locked = held.battlegrounds.every((each) => each.locked) ? one.locked : null, why = locked ?? (queue || invite || inBattle ? null : held.canQueue);
  let act: HTMLButtonElement;
  if (queue) act = button("Leave Queue", () => sendRequest({ type: "BATTLE_LEAVE", data: null }), "craft-button danger");
  else {
    act = button(held.party > 1 ? "Join as Party" : "Join Battle", () => { act.disabled = true; sendRequest({ type: "BATTLE_JOIN", data: null }); }, "craft-button");
    act.disabled = !!why || !!invite || inBattle;
  }
  const open = held.battlegrounds.filter((each) => !each.locked).length || held.battlegrounds.length;
  box.append(
    pageHead(one, ["Random Battleground", open > 1 ? `One of ${open}, picked by chance` : one.name, `${needed / 2 === one.teamSize ? one.teamSize : `${needed / 2} to ${one.teamSize}`} players a side`], act),
    skillBar({ skill: waiting, cap: needed }, "Players waiting"),
  );
  const line = standingLine(held, why);
  if (line) box.append(line);
  return box;
}

function bookPages(held: BattleOffer): HTMLElement[] {
  if (!held.battlegrounds.some((one) => one.id === chosen)) chosen = held.battlegrounds[0]?.id ?? null;
  const one = held.battlegrounds.find((each) => each.id === chosen), pages = element("div", "profession-pages"), detail = element("div", "profession-detail");
  if (one) {
    detail.append(aboutQueue(held, one), heading(one.name, reinforcementsOf(one)));
    if (one.description) detail.append(element("p", "profession-note", one.description));
    detail.append(objectiveList(one));
  }
  pages.append(listPage(held), detail);
  return [pages];
}

// ---- The window ----

const mayDraw = drawGuard(panel, () => render());

const ownName = (): string => String((Array.from(Cache.getInstance().players).find((p: any) => p.id === cachedPlayerId) as any)?.username ?? "").toLowerCase();

function render(): void {
  if (!mayDraw()) return;
  const box = document.getElementById("battle-body"), held: Held = {
    shown, details, score, result, own: ownName(), show: (change) => { shown = { ...shown, ...change }; render(); }, leave: () => sendRequest({ type: "BATTLE_QUIT", data: null }),
  };
  if (!box || !isBattleWindowOpen()) return;
  const now = battle(), scrolled = [...box.querySelectorAll(".profession-list, .craft-list")].map((list) => list.scrollTop), sure = box.querySelector("[data-sure]");
  // (the button that was pressed once stays as it is while the table counts on)
  hideItemTooltip();
  box.replaceChildren(...(now ? battlePages(held) : offer ? bookPages(offer) : []));
  const quit = now && sure ? box.querySelector<HTMLElement>(".battle-leave") : null;
  if (quit) askAgain(quit);
  // The table and the end of a battle stand in the middle of the screen.
  panel()?.classList.toggle("in-battle", !!now);
  box.querySelectorAll(".profession-list, .craft-list").forEach((list, i) => { list.scrollTop = scrolled[i] ?? 0; });
}

export const isBattleWindowOpen = (): boolean => panel()?.style.display === "flex";
const watch = (on: boolean) => { if (battle()) sendRequest({ type: "BATTLE_WATCH", data: { on } }); };

export function closeBattleWindow(): void {
  const node = panel();
  if (!node || !isBattleWindowOpen()) return;
  node.style.display = "none";
  node.classList.remove("open");
  hideItemTooltip();
  watch(false);
  sendRequest({ type: "BATTLE_CLOSE", data: null });
}
export function openBattleWindow(): void {
  const node = panel();
  if (!node) return;
  node.style.display = "flex";
  node.classList.add("open");
  render();
  if (battle()) watch(true);
  else sendRequest({ type: "BATTLE_OPEN", data: null });
}
/** The key: opens it when closed, closes it when open. */
export const toggleBattleWindow = (): void => (isBattleWindowOpen() ? closeBattleWindow() : openBattleWindow());

// ---- The way in ----

const POPUP = "battle-ready-popup";
let inviteMs = 0;

function invitePopup(invite: NonNullable<BattleStatus["invite"]>): void {
  if (document.getElementById(POPUP)) return;
  inviteMs = invite.leftMs;
  const popup = document.createElement("div"), title = document.createElement("h2"), what = document.createElement("p"), row = document.createElement("div"), bar = document.createElement("div");
  popup.id = POPUP;
  popup.className = "popup";
  title.innerText = "Battle Ready";
  what.textContent = invite.name;
  row.className = "button-container";
  const say = (enter: boolean) => () => sendRequest({ type: "BATTLE_ANSWER", data: { enter } });
  const decline = document.createElement("button"), accept = document.createElement("button");
  decline.id = "battle-decline";
  decline.innerText = "Leave Queue";
  decline.addEventListener("click", say(false));
  accept.id = "battle-accept";
  accept.innerText = "Enter Battle";
  accept.addEventListener("click", say(true));
  bar.className = "finder-left-bar";
  bar.append(document.createElement("div"));
  row.append(decline, accept);
  popup.append(title, what, bar, row);
  document.body.appendChild(popup);
}

// ---- The score at the top of the screen ----

function hud(): HTMLElement {
  let node = document.getElementById("battle-hud");
  if (!node) {
    node = element("div", "");
    node.id = "battle-hud";
    document.body.appendChild(node);
  }
  return node;
}

let hudText = "";
function showHud(): void {
  const now = battle();
  if (!now) {
    document.getElementById("battle-hud")?.remove();
    hudText = "";
    return;
  }
  const self: any = Array.from(Cache.getInstance().players).find((p: any) => p.id === cachedPlayerId);
  const pins = now.phase === "over" ? [] : battlePins().filter((pin) => pin.leftMs !== null), note = hudNote(now.phase, now.riseMs === null ? null : timeLeft(now.riseMs), !now.spectating && !!(self?.isDead || self?.isGhost));
  const time = clockText(timeLeft(now.leftMs));
  const text = JSON.stringify([now.sides.map((side) => side.left), time, note, pins.map((pin) => [pin.place.id, pin.place.contestedBy, Math.ceil(pin.leftMs! / 1000)])]);
  if (text === hudText) return;
  hudText = text;
  const node = hud(), board = element("div", "battle-board"), notes = element("div", "battle-notes");
  now.sides.forEach((one, at) => {
    const half = element("div", at ? "battle-half" : "battle-half first"), bar = element("span", "battle-bar"), fill = element("span", "battle-fill");
    fill.style.backgroundColor = one.color;
    fill.style.transform = `scaleX(${Math.max(0, Math.min(1, one.left / Math.max(1, one.full)))})`;
    bar.append(fill);
    half.append(element("span", "battle-art"), element("span", "battle-name", one.name), bar, element("span", "battle-left", `${one.left}`));
    board.append(half);
  });
  board.append(element("span", "battle-clock", time));
  if (note) notes.append(element("span", "battle-note", note));
  for (const pin of pins) {
    const flag = element("span", "battle-note");
    flag.append(seal(sideColor(pin.place.contestedBy)), element("span", "", `${pin.place.name} ${clockText(pin.leftMs! + 999)}`));
    notes.append(flag);
  }
  node.replaceChildren(board, notes);
}

/** What counts on by itself. */
function tick(): void {
  const gone = performance.now() - statusAt, waited = document.getElementById("battle-waited");
  if (waited && status.queue) waited.textContent = clockText(status.queue.waitedMs + gone);
  const bar = document.querySelector<HTMLElement>(`#${POPUP} .finder-left-bar > div`);
  if (bar && status.invite && inviteMs > 0) bar.style.width = `${Math.max(0, Math.min(100, ((status.invite.leftMs - gone) / inviteMs) * 100))}%`;
  const now = battle(), line = now && document.querySelector<HTMLElement>("#battle-body .battle-line");
  if (line) line.textContent = clockLine(now);
  showHud();
}
function keepCounting(): void {
  const needed = !!(battle() || status.queue || status.invite);
  if (needed && !clock) clock = setInterval(tick, 500);
  if (!needed && clock) { clearInterval(clock); clock = null; }
  tick();
}

// ---- What the engine says ----

/** What of the status the window's other half depends on. */
const standing = ({ queue, invite, inBattle }: BattleStatus): string => JSON.stringify([!!queue, !!invite, inBattle]);
/** The battle whose details opened by themselves: once, not again for one who comes back into it. */
const TOLD = "battle-told";

export function onBattlePacket(type: string, data: any): void {
  switch (type) {
    case "BATTLE_STATUS": {
      const before = standing(status);
      status = { queue: data?.queue ?? null, invite: data?.invite ?? null, inBattle: !!data?.inBattle };
      statusAt = performance.now();
      if (status.invite) invitePopup(status.invite);
      else document.getElementById(POPUP)?.remove();
      if (standing(status) !== before && isBattleWindowOpen() && !battle()) sendRequest({ type: "BATTLE_OPEN", data: null });
      break;
    }
    case "BATTLE_OFFER":
      offer = data && Array.isArray(data.battlegrounds) ? data : null;
      break;
    case "BATTLE_STATE": {
      const before = battle();
      setBattle(data);
      const now = battle();
      if (before?.id !== now?.id) {
        score = [];
        result = null;
        details = null;
        shown = { ...firstShown(), sort: shown.sort };
        closeBattleWindow();
      }
      break;
    }
    case "BATTLE_WAITING":
      for (const one of offer?.battlegrounds ?? []) Object.assign(one, data?.[one.id] ?? {});
      if (battle()) return;
      break;
    case "BATTLE_DETAILS": {
      details = data && Array.isArray(data.objectives) ? data : null;
      const id = battle()?.id ?? null;
      if (details && !battle()?.spectating && id !== sessionStorage.getItem(TOLD)) {
        if (id) sessionStorage.setItem(TOLD, id);
        shown = { ...shown, page: "details" };
        if (!isBattleWindowOpen()) openBattleWindow();
      }
      break;
    }
    case "BATTLE_MATES":
      return setMates(data);
    case "BATTLE_NEWS":
      return showWarning(String(data?.text ?? ""), 4500, data?.color ?? "#ffe6b0");
    case "BATTLE_SCORE":
      score = Array.isArray(data) ? data : [];
      break;
    case "BATTLE_RESULT":
      result = data ?? null;
      shown = { ...shown, page: "result" };
      if (!isBattleWindowOpen()) openBattleWindow();
      break;
  }
  render();
  keepCounting();
}

// ---- The flags ----

function standsAt(): BattlePlace | null {
  if (!battle()) return null;
  const self: any = Array.from(Cache.getInstance().players).find((p: any) => p.id === cachedPlayerId);
  if (!self || self.isDead || self.isGhost) return null;
  return flagAt(Number(self.position?.x ?? self.renderPosition?.x), Number(self.position?.y ?? self.renderPosition?.y));
}
const useFlag = (place: BattlePlace) => sendRequest({ type: "BATTLE_FLAG", data: { place: place.id } });

/** The interact key: uses the flag the player stands at. False when there is none for them. */
export function useNearestFlag(): boolean {
  const place = standsAt();
  if (place) useFlag(place);
  return !!place;
}
/** A click or a tap on the flag the player stands at. */
export function useFlagUnder(worldX: number, worldY: number): boolean {
  const place = standsAt();
  if (!place || Math.hypot(worldX - place.x, worldY - (place.y - 12)) > 40) return false;
  useFlag(place);
  return true;
}

const TOUCH = window.matchMedia?.("(hover: none) and (pointer: coarse)").matches ?? false;
export function renderFlagHint(ctx: CanvasRenderingContext2D): boolean {
  const place = TOUCH ? null : standsAt();
  if (!place) return false;
  const dpr = canvasDpr(), spot = worldToScreen(place.x, place.y - 46);
  drawKeyBadge(ctx, spot.x * dpr, spot.y * dpr, "interact", dpr * worldZoom(), PLAIN_BADGE);
  return true;
}

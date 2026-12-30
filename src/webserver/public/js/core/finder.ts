import { button, element, heading } from "./battleparts.js";
import { headFrame, placePicture, swirlMark } from "./battlepictures.js";
import { clockText } from "./clocktext.js";
import { boardFor, bossText, groupLine, offeredIn, personLine, ROLE_NAMES, ROLES, sizeOf, type Board, type FinderOffer, type FinderStatus, type Offered, type Person, type Role, type Roles } from "./finderrules.js";
import { drawGuard } from "./pressguard.js";
import { sendRequest } from "./socket.js";
import { hideItemTooltip, setupTextTooltip } from "./tooltip.js";
import { loadHeads } from "./windowpictures.js";

/**
 * The group finder (key I), laid out as the professions window: the dungeons and raids on its left page, the one picked on its right.
 * Easy ("lfg") is a queue that takes its group inside, and names nobody. The difficulties are a list of players and of groups, who ask each other.
 */

export interface Entrance { map: string; x: number; y: number; place?: string | null }

const LFG = "lfg";
/** How often a boss of a difficulty gives a character gear. */
const GEAR_TEXT: Record<string, string> = { daily: "Each boss gives you gear once a day.", weekly: "Each boss gives you gear once a week." };
/** How long an invitation from the list is shown as sent (ms). */
const INVITED_MS = 30_000;

let offer: FinderOffer | null = null;
let status: FinderStatus = { queue: null, check: null, group: null };
let board: Board = { mine: null, groups: [], players: [], asks: [] };
/** When the status came (performance.now), to count its times on from. */
let statusAt = 0;
type Kind = Offered["type"];
const KINDS: ReadonlyArray<readonly [Kind, string]> = [["dungeon", "Dungeons"], ["raid", "Raids"]];
let role: Role | null = null, mode = LFG, chosen: number | null = null;
/** The parts of the list that are open: none until the player opens one. */
const opened = new Set<Kind>();
const TOUCH = window.matchMedia?.("(hover: none) and (pointer: coarse)").matches ?? false;
let tapped: number | null = null;
let clock: ReturnType<typeof setInterval> | null = null;
const invited = new Map<string, number>();

const panel = () => document.getElementById("finder-container");
const send = (type: string, data: unknown = null) => () => sendRequest({ type, data });
const capital = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The entrance of the dungeon the player's group is going to, or null. */
export const groupEntrance = (): Entrance | null => status.group?.entrance ?? null;

// ---- The window ----

const picture = (one: Offered, size: number) => placePicture(one.picture?.map ?? null, one.picture ?? { x: 0, y: 0 }, size);

function modePicks(held: FinderOffer): HTMLElement {
  const row = element("div", "battle-picks");
  for (const { mode: value, label } of held.modes) {
    const pick = button("", () => { mode = value; render(); }, "profession-pick battle-pick");
    pick.append(element("span", "craft-name", label));
    pick.ariaPressed = String(value === mode);
    row.append(pick);
  }
  return row;
}

function listPage(all: ReturnType<typeof offeredIn>): HTMLElement {
  const list = element("div", "profession-list");
  const row = ({ one, level, locked }: (typeof all)[number]) => {
    const pick = button("", () => { chosen = one.id; tapped = null; render(); }, "profession-pick"), words = element("span", "profession-words"), here = boardFor(board, one.id, mode);
    const listed = here.groups.length + here.players.length;
    pick.ariaPressed = String(one.id === chosen);
    pick.disabled = !!locked;
    words.append(element("span", "craft-name", one.name), element("span", locked ? "profession-note battle-why" : "profession-note", locked ?? `Level ${level}${listed ? `, ${listed} listed` : ""}`));
    pick.append(swirlMark(one.type === "raid", 20), picture(one, 34), words);
    return pick;
  };
  for (const [kind, name] of KINDS) {
    // (what is locked comes last)
    const these = all.filter(({ one }) => one.type === kind).sort((a, b) => Number(!!a.locked) - Number(!!b.locked)), open = opened.has(kind);
    const fold = button("", () => { if (!opened.delete(kind)) opened.add(kind); render(); }, "profession-group finder-fold");
    fold.ariaExpanded = String(open);
    fold.append(element("span", "", name), element("span", "", `${these.length}`));
    list.append(fold, ...(!open ? [] : these.length ? these.map(row) : [skeleton(2, `No ${kind}s here.`)]));
  }
  return list;
}

/** What stands for a list with nothing in it: `count` rows as its rows are, with nothing on them. */
function skeleton(count: number, what: string, act = false): HTMLElement {
  const rows = element("div", "finder-skeleton");
  rows.role = "img";
  rows.ariaLabel = what;
  for (let i = 0; i < count; i++) {
    const row = element("div", "finder-ghost"), words = element("span", "finder-ghost-words");
    words.append(element("span", ""), element("span", ""));
    row.append(element("span", "finder-ghost-picture"), words, ...(act ? [element("span", "finder-ghost-act")] : []));
    rows.append(row);
  }
  return rows;
}

function pageHead(one: Offered, rank: string, acts: HTMLElement[]): HTMLElement {
  const head = element("div", "craft-head"), words = element("div", "profession-words"), side = element("div", "finder-acts");
  words.append(element("span", "profession-title", one.name), element("span", "profession-rank", rank), element("span", "profession-note", `${count(one.bosses.length, "boss", "bosses")}, ${sizeOf(one.slots)} players`));
  side.append(...acts);
  head.append(picture(one, 70), words);
  if (acts.length) head.append(side);
  return head;
}
function stateLine(text: string, refused = false): HTMLElement {
  const line = element("div", "profession-next");
  line.append(element("span", refused ? "battle-why" : "", text));
  return line;
}

/** The roles, under their heading with how many of the group's places are filled: the player's own is marked, and one they may take can be picked. */
function rolePart(held: FinderOffer, one: Offered, filled: Roles, own: Role | null, mayPick: boolean): HTMLElement[] {
  const row = element("div", "battle-picks");
  for (const each of ROLES) {
    const pick = button("", () => { role = each; render(); }, "profession-pick battle-pick");
    pick.append(element("span", "craft-name", ROLE_NAMES[each]), element("span", "profession-note", `${filled[each]} / ${one.slots[each]}`));
    pick.ariaPressed = String(each === own);
    pick.disabled = !mayPick || !held.roles.includes(each);
    row.append(pick);
  }
  return [heading("Roles", `${sizeOf(filled)} / ${sizeOf(one.slots)}`), row];
}
/** Whoever is in the player's group so far, as they would queue or be listed. */
const filledNow = (held: FinderOffer, one: Offered): Roles => (held.party > 1 && one.filled) || { tank: 0, healer: 0, damage: 0, [role!]: 1 };

const isInside = (map: string) => String((window as any).mapData?.name ?? "").replace(/\.json$/i, "").toLowerCase() === map.replace(/\.json$/i, "").toLowerCase();

/** Easy: the queue, by roles alone. */
function queuePage(held: FinderOffer, one: Offered, level: string): HTMLElement[] {
  const { queue, check } = status, group = status.group?.mode === LFG ? status.group : null, waits = queue ?? check, solo = held.party < 2;
  const noun = one.type === "raid" ? "Raid" : "Dungeon";
  let filled = filledNow(held, one), acts: HTMLButtonElement[] = [], line: HTMLElement, own: Role | null = solo ? role : null;
  if (waits && waits.dungeonId === one.id) {
    own = waits.role;
    if (queue) {
      const waited = element("span", "", clockText(queue.waitedMs + performance.now() - statusAt)), words = element("span", "", "Time in the queue: ");
      waited.id = "finder-waited";
      words.append(waited);
      line = element("div", "profession-next");
      line.append(words);
      filled = queue.filled;
      acts = [button("Leave Queue", send("FINDER_LEAVE"), "craft-button danger")];
    } else {
      line = stateLine(`Your group is found: ${check!.ready} of ${sizeOf(one.slots)} ready.`);
      filled = one.slots;
    }
  } else if (!waits && group?.dungeonId === one.id) {
    const inside = isInside(group.map), enter = button(`Enter ${noun}`, send("FINDER_ENTER"), "craft-button");
    enter.disabled = inside;
    acts = [enter, ...(group.canRefill ? [button("Find Player", send("FINDER_REFILL"), "craft-button small")] : [])];
    filled = group.filled;
    line = stateLine(inside ? "You are inside." : `Your group plays this ${noun.toLowerCase()}.`);
  } else {
    const why = waits ? `You are in the queue for ${waits.name}.` : board.mine ? "Remove your listing before you join the queue." : held.canQueue ?? one.refused;
    const find = button("Find Group", () => { find.disabled = true; sendRequest({ type: "FINDER_JOIN", data: { role, dungeon: one.id } }); }, "craft-button");
    find.disabled = !!why;
    acts = [find];
    line = why ? stateLine(why, true) : stateLine(solo ? "You are taken inside when your group is ready." : "Your party joins together and is taken inside.");
  }
  const box = element("div", "profession-about"), bosses = element("div", "craft-list");
  box.append(pageHead(one, `Level ${level}`, acts), line);
  const faces = element("div", "finder-bosses");
  one.bosses.forEach((boss, i) => {
    // (no tooltips on a touch screen: a tap shows the same under the row)
    const face = button("", () => { if (!TOUCH) return;
      tapped = tapped === i ? null : i;
      render();
      document.getElementById("finder-told")?.scrollIntoView({ block: "start" });
    }, "finder-boss");
    if (TOUCH) face.ariaPressed = String(tapped === i);
    face.ariaLabel = boss.name;
    face.append(headFrame(boss.head, 48));
    setupTextTooltip(face, () => ({ name: boss.name, type: boss.subname ?? "", text: bossText(boss, held.abilities) }));
    faces.append(face);
  });
  bosses.append(heading("Bosses", `${one.bosses.length}`), faces);
  const told = TOUCH && tapped !== null ? one.bosses[tapped] : undefined;
  if (told) {
    const name = element("p", "craft-name", told.name);
    name.id = "finder-told";
    bosses.append(name, element("p", "profession-note", bossText(told, held.abilities)));
  }
  return [box, ...rolePart(held, one, filled, own, solo && !waits), bosses];
}

function personRow(one: Person, note: string, acts: HTMLElement[], own = false, after = ""): HTMLElement {
  const row = element("div", "craft-row craft-recipe"), words = element("div", "craft-body");
  words.append(element("span", "craft-name", capital(one.name) + after), element("span", "profession-note", note));
  row.classList.toggle("own", own);
  row.append(headFrame(one.head, 34), words, ...acts);
  return row;
}

/** A difficulty: the players and the groups that are listed for it. */
function boardPage(held: FinderOffer, one: Offered, level: string, gear: string): HTMLElement[] {
  const { mine } = board, solo = held.party < 2, leads = solo || !held.canQueue, here = mine?.dungeonId === one.id && mine.mode === mode, label = held.modes.find((each) => each.mode === mode)?.label ?? "";
  const list = (as: "player" | "group") => send("FINDER_LIST", { as, role, mode, dungeon: one.id });
  const waits = status.queue ?? status.check;
  let acts: HTMLButtonElement[] = [], line = stateLine(GEAR_TEXT[gear] ?? "Your group travels to the entrance on its own.");
  if (here) {
    if (mine.leads) acts = [button("Remove Listing", send("FINDER_UNLIST"), "craft-button danger")];
    line = stateLine(mine.kind === "group" ? "Your group is listed." : "You are listed. Groups can invite you.");
  } else {
    acts = [button("List Group", list("group"), "craft-button"), ...(solo ? [button("List Myself", list("player"), "craft-button small")] : [])];
    const why = held.canQueue ? (solo ? held.canQueue : "Only the party leader can list your group.") : waits ? "Leave the LFG queue before you are listed." : null;
    for (const act of acts) act.disabled = !!why;
    if (why) line = stateLine(why, true);
    else if (mine) line = stateLine(`You are listed for ${held.dungeons.find((each) => each.id === mine.dungeonId)?.name ?? "another dungeon"}, ${held.modes.find((each) => each.mode === mine.mode)?.label ?? ""}.`);
  }
  const box = element("div", "profession-about"), all = element("div", "craft-list"), { groups, players } = boardFor(board, one.id, mode);
  box.append(pageHead(one, `${label}, level ${level}`, acts), line);
  if (here && board.asks.length) {
    all.append(heading("Requests", `${board.asks.length}`));
    for (const ask of board.asks) {
      const reply = (accept: boolean) => send("FINDER_REPLY", { name: ask.name, accept });
      all.append(personRow(ask, personLine(ask), [button("Accept", reply(true), "craft-button small"), button("Decline", reply(false), "craft-button small")]));
    }
  }
  all.append(heading("Groups", groups.length ? `${groups.length}` : ""));
  if (!groups.length) all.append(skeleton(2, "No groups are listed yet.", true));
  for (const group of groups) {
    const ask = button(group.asked ? "Cancel Request" : "Request Invite", send("FINDER_ASK", { group: group.id, role, on: !group.asked }), "craft-button small");
    ask.disabled = !!waits && !group.asked;
    all.append(personRow(group, groupLine(group), solo && !group.own ? [ask] : [], group.own, `, ${group.members} of ${group.size}`));
  }
  all.append(heading("Players", players.length ? `${players.length}` : ""));
  if (!players.length) all.append(skeleton(2, "No players are listed yet.", true));
  for (const one of players) {
    const sent = performance.now() - (invited.get(one.name) ?? -INVITED_MS) < INVITED_MS;
    const invite = button(sent ? "Invited" : "Invite", () => { invited.set(one.name, performance.now()); render(); sendRequest({ type: "FINDER_INVITE", data: { name: one.name } }); }, "craft-button small");
    invite.disabled = sent;
    all.append(personRow(one, personLine(one), leads && !one.own ? [invite] : [], one.own));
  }
  const group = status.group?.dungeonId === one.id && status.group.mode === mode ? status.group.filled : filledNow(held, one);
  return [box, ...rolePart(held, one, group, solo ? role : null, solo && !here), all];
}

function pages(held: FinderOffer): HTMLElement {
  if (!role || !held.roles.includes(role)) role = held.role;
  if (!held.modes.some((one) => one.mode === mode)) mode = held.modes[0]?.mode ?? LFG;
  const all = offeredIn(held.dungeons, mode), picked = all.find(({ one, locked }) => one.id === chosen && !locked), book = element("div", "profession-pages"), detail = element("div", "profession-detail"), whole = element("div", "battle-pages");
  if (picked) detail.append(...(mode === LFG ? queuePage(held, picked.one, picked.level) : boardPage(held, picked.one, picked.level, picked.gear)));
  else detail.append(stateLine("Choose a dungeon or a raid."), skeleton(5, ""));
  book.append(listPage(all), detail);
  whole.append(modePicks(held), book);
  return whole;
}

const mayDraw = drawGuard(panel, () => render());
/** What the page showed last: another one begins at its top. */
let shownPage = "";
function render(): void {
  const box = document.getElementById("finder-body");
  if (!box || !isFinderOpen() || !mayDraw()) return;
  const before = [...box.querySelectorAll(".profession-list, .craft-list")].map((list) => list.scrollTop);
  // (the tooltip of a boss that is still there stays: the window is drawn anew while others list themselves)
  const page = `${mode}:${chosen}`, same = page === shownPage;
  if (!same) hideItemTooltip();
  box.replaceChildren(...(offer ? [pages(offer)] : []));
  shownPage = page;
  box.querySelectorAll(".profession-list, .craft-list").forEach((list, i) => { if (same || i === 0) list.scrollTop = before[i] ?? 0; });
}

// ---- The ready check ----

const POPUP = "finder-ready-popup";

function readyPopup(check: NonNullable<FinderStatus["check"]>): void {
  let popup = document.getElementById(POPUP);
  if (popup && popup.dataset.match !== check.match) { popup.remove(); popup = null; }
  if (!popup) {
    popup = document.createElement("div");
    popup.id = POPUP;
    popup.className = "popup";
    popup.dataset.match = check.match;
    const title = document.createElement("h2"), what = document.createElement("p"), ready = document.createElement("p"), row = document.createElement("div"), bar = document.createElement("div");
    title.innerText = "Group Found";
    what.innerText = `${check.name}, ${ROLE_NAMES[check.role]}`;
    ready.className = "finder-count";
    row.className = "button-container";
    const say = (yes: boolean) => () => sendRequest({ type: "FINDER_READY", data: { match: check.match, ready: yes } });
    const decline = document.createElement("button"), accept = document.createElement("button");
    decline.id = "finder-decline";
    decline.innerText = "Decline";
    decline.addEventListener("click", say(false));
    accept.id = "finder-accept";
    accept.innerText = "Ready";
    accept.addEventListener("click", () => { accept.disabled = true; say(true)(); });
    bar.className = "finder-left-bar";
    bar.append(document.createElement("div"));
    row.append(decline, accept);
    popup.append(title, what, ready, bar, row);
    document.body.appendChild(popup);
  }
  popup.querySelector<HTMLElement>(".finder-count")!.innerText = `${check.ready} of ${sizeOf(check.slots)} ready`;
  if (check.answered) (popup.querySelector("#finder-accept") as HTMLButtonElement).disabled = true;
}

/** What counts on by itself: the time waited, and the time left to answer. */
let checkMs = 0;
function tick(): void {
  const gone = performance.now() - statusAt, { queue, check } = status, waited = document.getElementById("finder-waited");
  if (waited && queue) waited.textContent = clockText(queue.waitedMs + gone);
  const bar = document.querySelector<HTMLElement>(`#${POPUP} .finder-left-bar > div`);
  if (bar && check && checkMs > 0) bar.style.width = `${Math.max(0, Math.min(100, ((check.leftMs - gone) / checkMs) * 100))}%`;
}

// ---- What the engine says ----

/** FINDER_STATUS: where the player stands. */
export function onFinderStatus(data: any): void {
  const before = status.check?.match;
  status = { queue: data?.queue ?? null, check: data?.check ?? null, group: data?.group ?? null };
  statusAt = performance.now();
  if (status.check) {
    // (the whole time is what was left when it was first asked)
    if (status.check.match !== before) checkMs = status.check.leftMs;
    readyPopup(status.check);
  } else document.getElementById(POPUP)?.remove();
  render();
  tick();
  const counts = !!(status.queue || status.check);
  if (counts && !clock) clock = setInterval(tick, 1000);
  if (!counts && clock) { clearInterval(clock); clock = null; }
}

/** FINDER_OFFER: what the player can queue or be listed for. */
export function onFinderOffer(data: any): void {
  offer = data && Array.isArray(data.dungeons) ? data : null;
  render();
  loadHeads(offer?.dungeons.flatMap((one) => one.bosses.map((boss) => boss.head)) ?? []);
}

/** FINDER_BOARD: who is listed. */
export function onFinderBoard(data: any): void {
  board = { mine: data?.mine ?? null, groups: data?.groups ?? [], players: data?.players ?? [], asks: data?.asks ?? [] };
  // The first look at it is at what the player is listed for.
  if (opening && board.mine) {
    const { dungeonId } = board.mine, one = offer?.dungeons.find((each) => each.id === dungeonId);
    ({ mode } = board.mine);
    chosen = dungeonId;
    if (one) opened.add(one.type);
  }
  opening = false;
  render();
}

export const isFinderOpen = (): boolean => panel()?.style.display === "flex";
let opening = false;

export function closeFinder(): void {
  const node = panel();
  if (!node || !isFinderOpen()) return;
  node.style.display = "none";
  node.classList.remove("open");
  hideItemTooltip();
  sendRequest({ type: "FINDER_CLOSE", data: null });
}

/** The key: opens it when closed, closes it when open. */
export function toggleFinder(): void {
  const node = panel();
  if (!node) return;
  if (isFinderOpen()) return closeFinder();
  node.style.display = "flex";
  node.classList.add("open");
  const at = status.queue ?? status.check ?? status.group;
  if (at) {
    ({ mode, dungeonId: chosen } = at);
    opened.add(at.type);
  }
  opening = !at;
  render();
  sendRequest({ type: "FINDER_OPEN", data: null });
}

/** The player's party changed: what they can queue for may have too. */
export function finderPartyChanged(): void {
  if (isFinderOpen()) sendRequest({ type: "FINDER_OPEN", data: null });
}

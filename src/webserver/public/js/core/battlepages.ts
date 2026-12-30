import { battle, sideColor, timeLeft, type BattleView, type Side } from "./battlestate.js";
import { button, element, heading, objectiveList, pageHead, reinforcementsOf, seal, type Details } from "./battleparts.js";
import { calling, COLUMNS, count, feats, many, shownName, sortedBy, sortedScore, type ScoreRow, type Sorting } from "./battlescore.js";
import { clockText } from "./clocktext.js";
import { coinHtml } from "./coins.js";
import { itemFrame } from "./itemframe.js";
import { skillBar } from "./professionparts.js";
import { setupItemTooltip } from "./tooltip.js";

/** The battlegrounds' window while a battle is fought: what it is about, the scoreboard, and how it ended. */

export interface BattleResult {
  winner: Side | null; won: boolean; foughtMs: number;
  pay: { earned: boolean; coins: number; items: Array<{ name: string; quantity: number; info: any }>; mailed: boolean } | null;
}
export type Page = "result" | "details" | "score";
export interface Shown { page: Page; side: Side | null; sort: Sorting }
export const firstShown = (): Shown => ({ page: "details", side: null, sort: { by: "kills", turned: false } });
export interface Held {
  shown: Shown; details: Details | null; score: ScoreRow[]; result: BattleResult | null; own: string;
  show(change: Partial<Shown>): void; leave(): void;
}

/** What the clock says of the battle, for the line that counts on by itself. */
export function clockLine(now: BattleView): string {
  const left = clockText(timeLeft(now.leftMs));
  return now.phase === "preparing" ? `The battle begins in ${left}` : now.phase === "over" ? `The battle closes in ${left}` : `Time left: ${left}`;
}

function picks(now: BattleView, held: Held): HTMLElement {
  const row = element("div", "battle-picks"), { shown, score } = held;
  const pick = (text: string, on: boolean, change: Partial<Shown>, side: Side | null = null) => {
    const one = button("", () => held.show(change), "profession-pick battle-pick");
    if (side !== null) one.append(seal(sideColor(side)));
    one.append(element("span", "craft-name", text));
    one.ariaPressed = String(on);
    row.append(one);
  };
  if (held.result) pick("Result", shown.page === "result", { page: "result" });
  pick("Battleground", shown.page === "details", { page: "details" });
  pick("Everyone", shown.page === "score" && shown.side === null, { page: "score", side: null });
  for (const side of [0, 1] as const) pick(`${now.sides[side]!.name} (${score.filter((one) => one.side === side && one.here).length})`, shown.page === "score" && shown.side === side, { page: "score", side }, side);
  return row;
}

// Asked twice: leaving a battle that is still fought closes the queue to them for a while.
function leaveButton(now: BattleView, held: Held): HTMLButtonElement {
  if (now.spectating) return button("Stop Spectating", () => held.leave(), "craft-button battle-leave");
  const quit = button("Leave Battle", (): void => {
    if (now.phase === "over" || quit.dataset.sure) return held.leave();
    askAgain(quit);
  }, `craft-button battle-leave${now.phase === "over" ? "" : " danger"}`);
  return quit;
}
export function askAgain(quit: HTMLElement): void {
  quit.dataset.sure = "1";
  quit.textContent = "Leave for Good";
}

const about = (...parts: HTMLElement[]): HTMLElement => {
  const box = element("div", "profession-about");
  box.append(...parts);
  return box;
};

// ---- What the battle is about ----

function detailsPage(now: BattleView, held: Held): HTMLElement[] {
  const one = held.details, own = now.sides[now.side]!.name;
  const box = about(pageHead(one, [now.name, now.spectating ? "Spectating" : `You fight for ${own}`, clockLine(now)], leaveButton(now, held), true));
  if (!one) return [box];
  if (one.description) box.append(element("p", "profession-note", one.description));
  return [box, heading("Objectives", reinforcementsOf(one)), objectiveList(one)];
}

// ---- The scoreboard ----

function scoreRow(row: ScoreRow, own: string): HTMLElement {
  const line = element("div", "battle-row"), who = element("span", "battle-who"), what = element("span", "battle-class");
  who.append(seal(sideColor(row.side)), element("span", "craft-name", shownName(row.name)));
  what.append(element("span", "craft-name", row.className), element("span", "profession-note", row.spec));
  line.setAttribute("role", "row");
  line.classList.toggle("own", row.name.toLowerCase() === own);
  line.classList.toggle("gone", !row.here);
  line.append(who, what, ...COLUMNS.slice(2).map(([key]) => element("span", row[key] ? "battle-number" : "battle-number none", many(row[key] as number))));
  return line;
}

function scorePage(now: BattleView, held: Held): HTMLElement[] {
  const { shown: { side, sort }, score } = held, table = element("div", "battle-table craft-list"), top = element("div", "battle-row battle-columns");
  table.setAttribute("role", "table");
  top.setAttribute("role", "row");
  for (const [key, label] of COLUMNS) {
    const one = button("", () => held.show({ sort: sortedBy(sort, key) }), "battle-column");
    one.append(element("span", "", label));
    one.setAttribute("role", "columnheader");
    const down = (key !== "name" && key !== "className") !== sort.turned;
    if (sort.by === key) { one.dataset.sorted = down ? "down" : "up"; one.setAttribute("aria-sort", down ? "descending" : "ascending"); }
    top.append(one);
  }
  table.append(top, ...sortedScore(score, side, sort).map((row) => scoreRow(row, held.own)));
  const standing = now.sides.map((one) => `${one.name} ${many(one.left)}`).join(", ");
  return [about(pageHead(held.details, ["Scoreboard", standing, clockLine(now)], leaveButton(now, held), true)), table];
}

// ---- How it ended ----

function prizeRow(picture: HTMLElement | null, name: string | HTMLElement, note: string): HTMLElement {
  const row = element("div", "battle-prize"), words = element("span", "profession-words");
  words.append(typeof name === "string" ? element("span", "craft-name", name) : name);
  if (note) words.append(element("span", "profession-note", note));
  if (picture) row.append(picture);
  row.append(words);
  return row;
}

function gainsPage(held: Held): HTMLElement {
  const { pay } = held.result!, list = element("div", "profession-list"), own = held.score.find((row) => row.name.toLowerCase() === held.own);
  list.append(heading("Rewards"));
  for (const one of pay?.items ?? []) {
    const picture = itemFrame(one.info?.iconUrl, one.info?.quality, 34, one.name), quality = String(one.info?.quality ?? "");
    const row = prizeRow(picture, one.quantity > 1 ? `${one.name} x${one.quantity}` : one.name, quality.charAt(0).toUpperCase() + quality.slice(1));
    if (one.info) setupItemTooltip(row, () => ({ ...one.info }));
    list.append(row);
  }
  if (pay && pay.coins > 0) {
    const coins = element("span", "battle-coins");
    coins.innerHTML = coinHtml(pay.coins);
    list.append(prizeRow(null, coins, ""));
  }
  if (!pay?.items.length && !pay?.coins) list.append(element("div", "profession-free", pay && !pay.earned ? "You were not in the battle long enough for a reward." : "Nothing this time."));
  else if (pay.mailed) list.append(element("div", "profession-free", "Your bags were full. Your reward is in the mail."));
  if (own) {
    list.append(heading("Your battle"));
    for (const [name, note] of [
      [`${count(own.kills, "kill", "kills")}, ${count(own.deaths, "death", "deaths")}`, `${count(own.assists, "assist", "assists")}, ${count(own.flags, "flag", "flags")}`],
      [`${many(own.damage)} damage`, `${many(own.healing)} healing`],
    ] as const) list.append(prizeRow(null, name, note));
  }
  return list;
}

function resultPage(now: BattleView, held: Held): HTMLElement[] {
  const { winner, won, foughtMs } = held.result!, pages = element("div", "profession-pages"), detail = element("div", "profession-detail"), best = element("div", "craft-list");
  const title = winner === null ? "Draw" : won ? "Victory" : "Defeat", words = winner === null ? "Neither side won" : `${now.sides[winner]!.name} won the battle`;
  const box = about(pageHead(held.details, [title, words, `${now.name}, ${clockText(foughtMs)}`], leaveButton(now, held)));
  for (const one of now.sides) box.append(skillBar({ skill: one.left, cap: one.full }, one.name));
  const line = element("div", "profession-next");
  line.append(element("span", "battle-line", clockLine(now)));
  box.append(line);
  for (const { label, row, value } of feats(held.score)) {
    const each = element("div", "craft-row craft-recipe battle-feat"), body = element("div", "craft-body"), who = element("span", "profession-note", [shownName(row.name), calling(row)].filter(Boolean).join(", "));
    body.append(element("span", "craft-name", label), who);
    each.append(seal(sideColor(row.side)), body, element("span", "craft-name", many(value)));
    best.append(each);
  }
  detail.append(box, heading("Best of the battle"), best);
  pages.append(gainsPage(held), detail);
  return [pages];
}

/** All of the window for the battle that is fought. */
export function battlePages(held: Held): HTMLElement[] {
  const now = battle(), whole = element("div", "battle-pages");
  if (!now) return [];
  const { page } = held.shown;
  whole.append(picks(now, held), ...(page === "result" && held.result ? resultPage(now, held) : page === "score" ? scorePage(now, held) : detailsPage(now, held)));
  return [whole];
}

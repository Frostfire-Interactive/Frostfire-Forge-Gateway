// What the player just got, as a list beside their character: a row for each item in its quality's color, with its icon, and
// one for money. Rows come in one after another, stay a while and fade. How long they stay and how many show at once are
// game settings.

import { config } from "../web/global.js";
import { coinHtml } from "./coins.js";
import { itemFrame, qualityOf } from "./itemframe.js";
import { held, put, type LootLine } from "./lootlines.js";

/** ms between one row coming in and the next, and how long a row takes to leave (the CSS transition of .loot-row). */
const NEXT_MS = 130;
const LEAVE_MS = 260;

let staysMs = 5000;
let most = 6;
/** The game settings of the list, as the server sent them. */
export function setLootList(raw: any): void {
  if (Number(raw?.lootListSeconds) > 0) staysMs = Number(raw.lootListSeconds) * 1000;
  if (Number(raw?.lootListRows) > 0) most = Math.trunc(Number(raw.lootListRows));
}

interface Row { line: LootLine; node: HTMLElement; timer: number }
const rows: Row[] = [];
const waiting: LootLine[] = [];
let coming = 0;

function list(): { box: HTMLElement; rows: HTMLElement } {
  let box = document.getElementById("loot-list");
  if (!box) {
    box = document.createElement("div");
    box.id = "loot-list";
    box.className = "ui";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    const top = document.createElement("div");
    top.className = "loot-list-top";
    top.appendChild(document.createElement("span"));
    const inside = document.createElement("div");
    inside.className = "loot-list-rows";
    const bottom = document.createElement("div");
    bottom.className = "loot-list-bottom";
    box.append(top, inside, bottom);
    document.body.appendChild(box);
  }
  return { box, rows: box.querySelector<HTMLElement>(".loot-list-rows")! };
}

function fill(node: HTMLElement, line: LootLine): void {
  const quality = qualityOf(line.quality);
  node.dataset.quality = line.copper > 0 ? "money" : quality;
  const words = document.createElement("div");
  words.className = "loot-row-words";
  const name = document.createElement("div");
  name.className = "loot-row-name";
  const under = document.createElement("div");
  under.className = "loot-row-under";
  if (line.copper > 0) {
    const coin = document.createElement("span");
    coin.className = `loot-row-coin currency-icon currency-icon-${line.copper >= 10000 ? "gold" : line.copper >= 100 ? "silver" : "copper"}`;
    name.innerHTML = coinHtml(line.copper);
    under.textContent = "Money";
    words.append(name, under);
    node.replaceChildren(coin, words);
    return;
  }
  name.textContent = line.name;
  under.textContent = quality[0]!.toUpperCase() + quality.slice(1);
  words.append(name, under);
  const parts: HTMLElement[] = [itemFrame(line.icon || `${config.ASSET_SERVER_URL}/icon?name=missing_icon`, quality, 38, ""), words];
  if (line.quantity > 1) {
    const count = document.createElement("div");
    count.className = "loot-row-count";
    count.textContent = `x${line.quantity}`;
    parts.push(count);
  }
  node.replaceChildren(...parts);
}

function leave(row: Row): void {
  const at = rows.indexOf(row);
  if (at === -1) return;
  rows.splice(at, 1);
  window.clearTimeout(row.timer);
  // From the height it has to none, so the rows over it come down smoothly.
  row.node.style.height = `${row.node.offsetHeight}px`;
  void row.node.offsetHeight;
  row.node.classList.add("leaving");
  row.node.style.height = "0px";
  window.setTimeout(() => {
    row.node.remove();
    if (rows.length === 0 && waiting.length === 0) document.getElementById("loot-list")?.classList.remove("shown");
  }, LEAVE_MS);
}

function stay(row: Row): void {
  window.clearTimeout(row.timer);
  row.timer = window.setTimeout(() => leave(row), staysMs);
}

function comeIn(): void {
  coming = 0;
  const line = waiting.shift();
  if (!line) return;
  const { box, rows: inside } = list();
  box.classList.add("shown");
  const node = document.createElement("div");
  node.className = "loot-row";
  fill(node, line);
  inside.appendChild(node);
  // Drawn where it starts from, then let in.
  void node.offsetHeight;
  node.classList.add("in");
  const row: Row = { line, node, timer: 0 };
  rows.push(row);
  stay(row);
  while (rows.length > most) leave(rows[0]!);
  if (waiting.length > 0) coming = window.setTimeout(comeIn, NEXT_MS);
}

/** Adds an item or money the player got (LOOT_RECEIVED). More of what a row already shows is added to that row. */
export function showLoot(data: any): void {
  const line = held(data);
  if (!line) return;
  const same = put(line, rows.map((row) => row.line), waiting);
  const row = rows.find((shown) => shown.line === same);
  if (row) {
    fill(row.node, row.line);
    row.node.classList.remove("again");
    void row.node.offsetHeight;
    row.node.classList.add("again");
    stay(row);
  } else if (!coming) comeIn();
}

import { config } from "../web/global.js";
import { sendRequest, cachedPlayerId } from "./socket.js";
import { showNotification } from "./notifications.js";
import Cache from "./cache.js";
import { itemFrame, ITEM_QUALITIES } from "./itemframe.js";
import { setupItemTooltip, hideItemTooltip } from "./tooltip.js";
import { openInventory } from "./input.js";
import { coinHtml } from "./coins.js";
import { spareOf } from "./trade.js";
import { teleportsHome, isSoulbound } from "./consumables.js";
import { AUCTION_DEFAULTS, AUCTION_HOURS, PENDING_OPEN_MS, acceptsList, bandText, coinText, coinsOf, depositPreview, digitsOnly, isOwnListing, pendingLapsed, priceMaxWorth, typedText, wholeAmount, worthOf, type AuctionRules, type Coins } from "./auctionrules.js";

const cache = Cache.getInstance();

interface ListedItem { name: string; quantity?: number; quality?: string; icon?: string | null; iconUrl?: string; [field: string]: unknown }
interface Listing { id: number; item: ListedItem; quantity: number; price: Coins; unit: Coins; seller: string; band: string; own?: boolean }
type Tab = "browse" | "sell" | "mine";
interface Query { text: string; type: string; quality: string; sort: string; page: number }
interface AuctionState { npcId: number; name: string | null; rows: Listing[]; page: number; pages: number; mine: Listing[] | null }

/** How far the player may walk from the auctioneer before the window closes: a little past where the server stops dealing. */
const CLOSE_RADIUS = 160;
const QUALITY_COLORS: Record<string, string> = {
  common: "#FFF1DA", uncommon: "#1eff00", rare: "#4d9bff", epic: "#c06bff", legendary: "#ff8000",
};
const TYPES = ["consumable", "equipment", "material", "miscellaneous"];
const SORTS: Array<[string, string]> = [["price", "Price"], ["unit", "Unit price"], ["time", "Time left"], ["name", "Name"]];

let state: AuctionState | null = null;
let popup: HTMLDivElement | null = null;
let tab: Tab = "browse";
/** The auctioneer the player asked to open, until its first list arrives or PENDING_OPEN_MS pass: a list that nobody asked for opens nothing. */
let pending: { npcId: number; name: string | null; at: number } | null = null;
let query: Query = { text: "", type: "all", quality: "all", sort: "price", page: 1 };
let status = "";
/** The terms from the latest list the server sent; the defaults until one arrives with them. */
let rules: AuctionRules = AUCTION_DEFAULTS;
/** What is being listed, kept while the window is drawn again. */
let draft = { item: "", quantity: 1, price: { gold: 0, silver: 0, copper: 0 } as Coins, hours: 12 as number };

const iconOf = (item: ListedItem) => item.iconUrl || (item.icon ? `${config.ASSET_SERVER_URL}/icon?name=${encodeURIComponent(item.icon)}` : null);
const qualityColor = (quality: unknown) => QUALITY_COLORS[String(quality ?? "common").toLowerCase()] ?? QUALITY_COLORS.common;
const shown = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const whole = wholeAmount;

function me(): any {
  return Array.from(cache.players).find((player: any) => player.id === cachedPlayerId);
}

/** The player's coins, counted in copper. */
function purse(): number {
  return worthOf(me()?.currency ?? {});
}

/** Whether the auction window is open. */
export function isAuctionOpen(): boolean {
  return state !== null;
}

/** The player is talking to an auctioneer: the server answers with its listings (AUCTION_LIST), and the window opens when they arrive. */
export function expectAuction(npcId: number, name: string | null) {
  const asked = { npcId: Number(npcId), name: name ?? null, at: Date.now() };
  pending = asked;
  // An open the server never answers is given up, so a list sent much later opens nothing.
  setTimeout(() => { if (pending === asked) pending = null; }, PENDING_OPEN_MS);
}

function search(page = query.page) {
  if (!state) return;
  query.page = Math.max(1, page);
  sendRequest({ type: "AUCTION_SEARCH", data: { npcId: state.npcId, ...query } });
}

function askMine() {
  if (state) sendRequest({ type: "AUCTION_MINE", data: { npcId: state.npcId } });
}

// Escape closes the window, or leaves the field being typed in. Seen first, so the game's own Escape (the pause menu) is not opened under it.
function onKey(event: KeyboardEvent) {
  if (event.code !== "Escape" || !popup) return;
  event.stopPropagation();
  const field = document.activeElement as HTMLElement | null;
  if (field && popup.contains(field) && (field.tagName === "INPUT" || field.tagName === "SELECT")) field.blur();
  else closeAuction();
}

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const made = document.createElement("button");
  made.type = "button";
  made.className = className;
  made.innerText = label;
  made.addEventListener("click", onClick);
  return made;
}

function priceEl(coins: Coins, short = false): HTMLSpanElement {
  const price = document.createElement("span");
  price.className = `auction-price${short ? " short" : ""}`;
  price.innerHTML = coinHtml(worthOf(coins)) || coinText(coins);
  return price;
}

function nameEl(item: ListedItem, quantity: number): HTMLSpanElement {
  const name = document.createElement("span");
  name.className = "auction-name";
  name.style.color = qualityColor(item.quality);
  name.innerText = quantity > 1 ? `${item.name} x${quantity}` : item.name;
  return name;
}

/** The item of a listing, with its icon and tooltip, as mail shows one. */
function itemCell(item: ListedItem, quantity: number): HTMLDivElement {
  const cell = document.createElement("div");
  cell.className = "auction-item";
  cell.appendChild(itemFrame(iconOf(item), item.quality, 32, item.name));
  cell.appendChild(nameEl(item, quantity));
  setupItemTooltip(cell, () => ({ ...item, iconUrl: iconOf(item) }));
  return cell;
}

function pageOf(): HTMLDivElement {
  const page = document.createElement("div");
  page.className = "auction-page";
  return page;
}

function none(text: string): HTMLParagraphElement {
  const made = document.createElement("p");
  made.className = "auction-none";
  made.innerText = text;
  return made;
}

function select(label: string, options: Array<[string, string]>, value: string, onChange: (value: string) => void): HTMLSelectElement {
  const made = document.createElement("select");
  made.className = "auction-select";
  made.setAttribute("aria-label", label);
  for (const [key, text] of options) {
    const option = document.createElement("option");
    option.value = key;
    option.innerText = text;
    made.appendChild(option);
  }
  made.value = value;
  made.addEventListener("change", () => onChange(made.value));
  return made;
}

// -------------------------------------------------------------------- browse

function listingRow(listing: Listing, action: HTMLElement): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "auction-row";
  const unit = priceEl(listing.unit);
  unit.title = "Price of one";
  const time = document.createElement("span");
  time.className = "auction-time";
  time.innerText = bandText(listing.band);
  const seller = document.createElement("span");
  seller.className = "auction-seller";
  seller.innerText = listing.seller;
  const quantity = document.createElement("span");
  quantity.className = "auction-qty";
  quantity.innerText = String(listing.quantity);
  row.append(itemCell(listing.item, 1), quantity, unit, priceEl(listing.price, purse() < worthOf(listing.price)), time, seller, action);
  return row;
}

function buyButton(listing: Listing): HTMLButtonElement {
  const own = isOwnListing(listing);
  const can = purse() >= worthOf(listing.price);
  const buy = button("Buy", "auction-button auction-go", () => {
    hideItemTooltip();
    status = "";
    sendRequest({ type: "AUCTION_BUY", data: { npcId: state!.npcId, id: listing.id } });
  });
  buy.disabled = own || !can;
  buy.title = own ? "That is your own auction." : can ? "" : "You cannot afford that.";
  return buy;
}

function renderBrowse(page: HTMLElement) {
  const bar = document.createElement("div");
  bar.className = "auction-search";
  const text = document.createElement("input");
  text.type = "text";
  text.className = "auction-text";
  text.maxLength = 64;
  text.placeholder = "Search";
  text.value = query.text;
  text.setAttribute("aria-label", "Search by name");
  text.addEventListener("input", () => { query.text = text.value; });
  text.addEventListener("keydown", (event) => { if (event.key === "Enter") search(1); });
  const type = select("Type", [["all", "All types"], ...TYPES.map((kind): [string, string] => [kind, shown(kind)])], query.type, (value) => { query.type = value; search(1); });
  const quality = select("Quality", [["all", "All qualities"], ...ITEM_QUALITIES.map((kind): [string, string] => [kind, shown(kind)])], query.quality, (value) => { query.quality = value; search(1); });
  const sort = select("Sort by", SORTS, query.sort, (value) => { query.sort = value; search(1); });
  bar.append(text, type, quality, sort, button("Search", "auction-button", () => search(1)));

  const head = document.createElement("div");
  head.className = "auction-head";
  for (const label of ["Item", "Qty", "Unit", "Total", "Time", "Seller", ""]) {
    const cell = document.createElement("span");
    cell.innerText = label;
    head.appendChild(cell);
  }

  const list = document.createElement("div");
  list.className = "auction-list";
  if (state!.rows.length === 0) list.appendChild(none("Nothing is for sale."));
  else list.append(...state!.rows.map((listing) => listingRow(listing, buyButton(listing))));

  const pager = document.createElement("div");
  pager.className = "auction-pager";
  const back = button("<", "auction-button", () => search(state!.page - 1));
  back.disabled = state!.page <= 1;
  const next = button(">", "auction-button", () => search(state!.page + 1));
  next.disabled = state!.page >= state!.pages;
  const count = document.createElement("span");
  count.innerText = `${state!.page} / ${state!.pages}`;
  pager.append(back, count, next);

  page.append(bar, head, list, pager);
}

// ---------------------------------------------------------------------- sell

/** Why a held item cannot be listed, as the server refuses it: empty when it can. */
function whyNot(held: any): string {
  if (held.type === "quest") return "is a quest item";
  if (teleportsHome(held)) return "cannot be listed";
  if (isSoulbound(held)) return "is soulbound";
  if (spareOf(held.name) <= 0) return "is in use";
  return "";
}

const heldNamed = (name: string): any => (cache.inventory || []).find((item: any) => String(item.name).toLowerCase() === name.toLowerCase());

/** Picks an item from the bags to list, on the Sell tab: a right-click or a drag from the bags while the window is open. */
export function sellAuctionItem(name: string) {
  if (!state) return;
  hideItemTooltip();
  tab = "sell";
  const held = heldNamed(String(name ?? ""));
  const why = held ? whyNot(held) : "";
  if (!held) status = "You no longer have that item.";
  else if (why) status = why === "cannot be listed" ? `${held.name} cannot be listed.` : `${held.name} ${why} and cannot be listed.`;
  else {
    draft = { ...draft, item: held.name, quantity: Math.min(Math.max(1, draft.quantity), Math.max(1, spareOf(held.name))) };
    status = "";
  }
  render();
}

/** Lets `target` take an item dragged from the bags, which is then picked to list. */
function takesBagDrops(target: HTMLElement) {
  target.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("inventory-item-name")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    target.classList.add("drop");
  });
  target.addEventListener("dragleave", () => target.classList.remove("drop"));
  target.addEventListener("drop", (event) => {
    target.classList.remove("drop");
    const name = event.dataTransfer?.getData("inventory-item-name");
    if (!name) return;
    event.preventDefault();
    event.stopPropagation();
    sellAuctionItem(name);
  });
}

function renderSell(page: HTMLElement) {
  const held = draft.item ? heldNamed(draft.item) : null;
  if (draft.item && (!held || whyNot(held))) draft.item = "";

  const bags = document.createElement("div");
  bags.className = "auction-list auction-bags";
  takesBagDrops(bags);
  const sellable = (cache.inventory || []).filter((item: any) => item && item.name && !whyNot(item));
  if (sellable.length === 0) bags.appendChild(none("You have nothing to sell."));
  for (const item of sellable) {
    const row = document.createElement("div");
    row.className = "auction-row auction-pick";
    row.setAttribute("aria-selected", String(draft.item === item.name));
    // What can be listed: equipped items and bags in use are not counted.
    row.appendChild(itemCell(item, spareOf(item.name)));
    row.addEventListener("click", () => {
      draft = { ...draft, item: item.name, quantity: Math.min(Math.max(1, draft.quantity), Math.max(1, spareOf(item.name))) };
      status = "";
      render();
    });
    bags.appendChild(row);
  }
  page.appendChild(bags);

  const form = document.createElement("div");
  form.className = "auction-form";
  page.appendChild(form);
  const chosen = draft.item ? heldNamed(draft.item) : null;
  if (!chosen) {
    form.appendChild(none("No item selected."));
    return;
  }
  const spare = Math.max(1, spareOf(chosen.name));
  draft.quantity = Math.min(spare, Math.max(1, draft.quantity));

  const field = (label: string, ...controls: HTMLElement[]) => {
    const wrap = document.createElement("div");
    wrap.className = "auction-field";
    const caption = document.createElement("span");
    caption.innerText = label;
    wrap.append(caption, ...controls);
    form.appendChild(wrap);
  };
  const number = (label: string, value: number, most: number, onInput: (value: number) => void) => {
    const input = document.createElement("input");
    // Text that takes digits, not a number field: a redraw can then put the caret back where it was.
    input.type = "text";
    input.inputMode = "numeric";
    input.className = "auction-amount";
    input.dataset.amount = "";
    input.value = String(value);
    input.setAttribute("aria-label", label);
    input.addEventListener("input", () => {
      // Only digits: "1,500" is 1500, and the caret stays after what was typed.
      const cleaned = digitsOnly(input.value, input.selectionStart);
      if (cleaned.text !== input.value) {
        input.value = cleaned.text;
        input.setSelectionRange(cleaned.caret, cleaned.caret);
      }
      onInput(whole(cleaned.text, most));
      update();
    });
    input.addEventListener("change", () => { input.value = String(Math.max(Number(input.dataset.least) || 0, whole(input.value, most))); });
    return input;
  };

  const quantity = number("How many to list", draft.quantity, spare, (value) => { draft.quantity = Math.max(1, value); });
  quantity.dataset.least = "1";
  field("Quantity", quantity);
  field("Price for all",
    number("Gold", draft.price.gold, 9999999, (value) => { draft.price.gold = value; }),
    number("Silver", draft.price.silver, 99, (value) => { draft.price.silver = value; }),
    number("Copper", draft.price.copper, 99, (value) => { draft.price.copper = value; }));

  const hours = document.createElement("div");
  hours.className = "auction-hours";
  for (const length of AUCTION_HOURS) {
    const pick = button(`${length}h`, "auction-button", () => { draft.hours = length; render(); });
    pick.setAttribute("aria-pressed", String(draft.hours === length));
    hours.appendChild(pick);
  }
  field("Runs for", hours);

  const sums = document.createElement("div");
  sums.className = "auction-sums";
  form.appendChild(sums);
  const post = button("Post", "auction-button auction-go auction-post", () => {
    hideItemTooltip();
    status = "";
    sendRequest({ type: "AUCTION_POST", data: { npcId: state!.npcId, item: chosen.name, quantity: draft.quantity, price: { ...draft.price }, hours: draft.hours } });
  });
  form.appendChild(post);

  // The sums follow the fields: the deposit and the cut are shown before anything is posted.
  function update() {
    const price = worthOf(draft.price);
    const { deposit, cut, payout } = depositPreview(price, draft.hours, rules);
    const priceMax = priceMaxWorth(rules);
    const lines: Array<[string, string, boolean]> = [
      ["Deposit", coinText(coinsOf(deposit)), false],
      ["Cut if it sells", coinText(coinsOf(cut)), false],
      ["You receive if it sells", coinText(coinsOf(payout)), false],
    ];
    sums.replaceChildren(...lines.map(([label, value, short]) => {
      const line = document.createElement("div");
      line.className = `auction-sum${short ? " short" : ""}`;
      const name = document.createElement("span");
      name.innerText = label;
      const amount = document.createElement("span");
      amount.innerText = value;
      line.append(name, amount);
      return line;
    }));
    post.disabled = price <= 0 || price > priceMax || purse() < deposit;
    post.title = price <= 0 ? "Enter a price." : price > priceMax ? "That price is too high." : purse() < deposit ? "You cannot afford the deposit." : "";
  }
  update();
}

// ------------------------------------------------------------------- my auctions

function renderMine(page: HTMLElement) {
  const list = document.createElement("div");
  list.className = "auction-list";
  const mine = state!.mine;
  if (mine === null) list.appendChild(none("Loading."));
  else if (mine.length === 0) list.appendChild(none("You have nothing listed."));
  else {
    list.append(...mine.map((listing) => {
      const cancel = button("Cancel", "auction-button auction-stop", () => {
        hideItemTooltip();
        status = "";
        sendRequest({ type: "AUCTION_CANCEL", data: { npcId: state!.npcId, id: listing.id } });
      });
      return listingRow(listing, cancel);
    }));
  }
  page.appendChild(list);
}

// -------------------------------------------------------------------- the window

/** The field being typed in, so a redraw can put the player back in it with their own text and the caret where it was. */
function typingIn(): { label: string; text: string | null; start: number | null; end: number | null } | null {
  const field = document.activeElement as HTMLInputElement | HTMLSelectElement | null;
  if (!popup || !field || !popup.contains(field) || (field.tagName !== "INPUT" && field.tagName !== "SELECT")) return null;
  const label = field.getAttribute("aria-label");
  if (!label) return null;
  if (!(field instanceof HTMLInputElement)) return { label, text: null, start: null, end: null };
  return { label, text: field.dataset.amount !== undefined ? field.value : null, start: field.selectionStart, end: field.selectionEnd };
}

/** Puts the player back in the field they were typing in, which the redraw made again. */
function typeOn(typing: NonNullable<ReturnType<typeof typingIn>>) {
  if (!popup) return;
  const field = Array.from(popup.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")).find((one) => one.getAttribute("aria-label") === typing.label);
  if (!field) return;
  field.focus({ preventScroll: true });
  if (!(field instanceof HTMLInputElement)) return;
  // An amount keeps what was typed (a cleared field stays empty) unless the redraw changed the amount.
  const kept = typing.text === null || typedText(typing.text, field.value, Number(field.dataset.least) || 0) === typing.text;
  if (typing.text !== null && kept) field.value = typing.text;
  const end = field.value.length;
  if (kept && typing.start !== null) field.setSelectionRange(Math.min(typing.start, end), Math.min(typing.end ?? typing.start, end));
  else field.setSelectionRange(end, end);
}

function render() {
  if (!state || !popup) return;
  hideItemTooltip();
  const typing = typingIn();
  (popup.querySelector("h2") as HTMLElement).innerText = state.name || "Auction House";

  const tabs = popup.querySelector(".auction-tabs") as HTMLElement;
  tabs.replaceChildren(...([["browse", "Browse"], ["sell", "Sell"], ["mine", "My Auctions"]] as Array<[Tab, string]>).map(([which, label]) => {
    const pick = button(label, "auction-tab", () => {
      if (tab === which) return;
      tab = which;
      status = "";
      if (which === "mine") askMine();
      render();
    });
    pick.setAttribute("role", "tab");
    pick.setAttribute("aria-selected", String(tab === which));
    if (which === "sell") takesBagDrops(pick);
    return pick;
  }));

  const body = popup.querySelector(".auction-body") as HTMLElement;
  const scrolled = (body.querySelector(".auction-list") as HTMLElement | null)?.scrollTop ?? 0;
  const page = pageOf();
  if (tab === "browse") renderBrowse(page);
  else if (tab === "sell") renderSell(page);
  else renderMine(page);
  body.replaceChildren(page);
  const list = page.querySelector(".auction-list") as HTMLElement | null;
  if (list) list.scrollTop = scrolled;

  (popup.querySelector(".auction-status") as HTMLElement).innerText = status;

  if (typing) typeOn(typing);
}

function build(): HTMLDivElement {
  const made = document.createElement("div");
  made.id = "auction-window";
  made.className = "ui";
  made.setAttribute("role", "dialog");
  made.setAttribute("aria-label", "Auction House");

  const title = document.createElement("h2");
  const tabs = document.createElement("div");
  tabs.className = "auction-tabs";
  tabs.setAttribute("role", "tablist");
  const body = document.createElement("div");
  body.className = "auction-body";
  const line = document.createElement("p");
  line.className = "auction-status";
  line.setAttribute("role", "status");

  // Its own look, the vendor's Close, not the small buttons'.
  const close = button("Close", "", closeAuction);
  close.id = "auction-close";
  const buttons = document.createElement("div");
  buttons.className = "button-container";
  buttons.appendChild(close);

  made.append(title, tabs, body, line, buttons);
  // A right-click on the window is not a right-click on the world under it.
  made.addEventListener("contextmenu", (event) => event.preventDefault());
  return made;
}

/** The page of listings the server sent (AUCTION_LIST): opens the window the first time, and the bags with it. */
export function showAuctionList(data: { npcId: number; rows: Listing[]; page: number; pages: number; rules?: Partial<AuctionRules> }) {
  if (!data || !Array.isArray(data.rows)) return;
  const npcId = Number(data.npcId);
  if (pendingLapsed(pending, Date.now())) pending = null;
  // A list nobody asked for: not this window's auctioneer, nor the one the player asked to open.
  if (!acceptsList(state?.npcId ?? null, pending?.npcId ?? null, npcId)) return;
  const sent = data.rules;
  const valid = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0;
  rules = sent && valid(sent.cutPercent) && valid(sent.depositPercent) && valid(sent.depositMinCopper) && valid(sent.priceMaxGold)
    ? { cutPercent: sent.cutPercent!, depositPercent: sent.depositPercent!, depositMinCopper: sent.depositMinCopper!, priceMaxGold: sent.priceMaxGold! }
    : AUCTION_DEFAULTS;
  const opening = state === null || state.npcId !== npcId;
  state = {
    npcId,
    name: opening ? pending?.name ?? null : state!.name,
    rows: data.rows,
    page: Math.max(1, Number(data.page) || 1),
    pages: Math.max(1, Number(data.pages) || 1),
    mine: opening ? null : state!.mine,
  };
  query.page = state.page;
  pending = null;

  if (!popup) {
    popup = build();
    document.body.appendChild(popup);
    document.addEventListener("keydown", onKey, true);
  }
  if (opening) {
    tab = "browse";
    status = "";
    query = { text: "", type: "all", quality: "all", sort: "price", page: state.page };
    draft = { item: "", quantity: 1, price: { gold: 0, silver: 0, copper: 0 }, hours: 12 };
    openInventory();
  }
  render();
}

/** The player's own listings the server sent (AUCTION_MINE). */
export function showAuctionMine(data: { rows: Listing[] }) {
  if (!state || !data || !Array.isArray(data.rows)) return;
  state.mine = data.rows;
  render();
}

/** The server's word on a post, a purchase or a cancel (AUCTION_ANSWER). What changed is asked for again; nothing waits on this. */
export function auctionAnswer(data: { ok: boolean; message: string }) {
  if (!state) {
    // A refused open: there is no window to say so in.
    if (pending && data?.message) showNotification(String(data.message), true, false);
    pending = null;
    return;
  }
  status = String(data?.message ?? "");
  if (data?.ok === true) {
    if (tab === "browse") search();
    else askMine();
    if (tab === "sell") draft = { ...draft, item: "", quantity: 1 };
  }
  render();
}

/** The window goes: the player closed it or walked off. */
export function closeAuction() {
  document.removeEventListener("keydown", onKey, true);
  hideItemTooltip();
  popup?.remove();
  popup = null;
  state = null;
  pending = null;
  status = "";
}

/** The player's coins or bags changed while the window is open: what they can afford and what they can list is shown again. */
export function refreshAuction() {
  if (state) render();
}

// Walking away from the auctioneer closes the window, as it does a vendor's. Past the radius the server refuses a request anyway.
(window as any).updateAuctionProximity = (playerX: number, playerY: number) => {
  if (!state) return;
  const npc = (cache.npcs || []).find((held: any) => Number(held.id) === state!.npcId);
  if (!npc || npc.hidden) return closeAuction();
  const x = Number(npc.position?.x);
  const y = Number(npc.position?.y);
  if (Number.isFinite(x) && Number.isFinite(y) && Math.hypot(playerX - x, playerY - y) > CLOSE_RADIUS) closeAuction();
};

import { sendRequest } from "./socket.js";
import {
  getQuest,
  getEntry,
  getActiveQuests,
  getSelectedQuestId,
  setSelectedQuestId,
  isTracked,
  toggleTracked,
  objectiveLabel,
  makeRewardSlot,
} from "./quest.js";

/**
 * The quest log (key L): a two-page book. The left page lists the quests in the log by zone (a zone folds), each with
 * a box that tracks it on screen, its level, and how far along it is; the right page reads the quest chosen there:
 * its text, objectives, rewards, and the buttons to track or abandon it.
 */

const READY_PICTURE = "/img/ui/ui-quest-complete.png";

/** Zones folded shut on the left page, kept while the log is closed and opened again. */
const folded = new Set<string>();

function byId(id: string): HTMLElement | null {
  return document.getElementById(id);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function isQuestLogOpen(): boolean {
  return byId("quest-log-container")?.style.display === "block";
}

export function openQuestLog(questId?: number | null): void {
  const box = byId("quest-log-container");
  if (!box) return;
  box.style.display = "block";
  box.classList.add("open");
  if (questId !== undefined && questId !== null) setSelectedQuestId(questId);
  render();
}

/** Drawn again when open (after the log, an entry or progress arrives). */
export function refreshOpenLog(): void {
  if (isQuestLogOpen()) render();
}

export function closeQuestLog(): void {
  const box = byId("quest-log-container");
  if (!box) return;
  box.style.display = "none";
  box.classList.remove("open");
}

export function toggleQuestLog(): boolean {
  if (isQuestLogOpen()) {
    closeQuestLog();
    return false;
  }
  openQuestLog();
  return true;
}

interface ObjectiveRow {
  label: string;
  count: number;
  required: number;
  done: boolean;
}

function objectiveRows(questId: number): ObjectiveRow[] {
  const quest = getQuest(questId);
  const entry = getEntry(questId);
  return (quest?.objectives || []).map((o) => {
    const required = Math.max(1, Number(o.required_count) || 1);
    const count = Math.min(Number(entry?.progress?.[o.id]) || 0, required);
    return { label: objectiveLabel(o), count, required, done: count >= required };
  });
}

/** The quests in the log, by zone in the order they were first met, each zone's quests by id. */
function questsByZone(): Map<string, number[]> {
  const zones = new Map<string, number[]>();
  const ids = getActiveQuests().map((e) => e.quest_id).filter((id) => getQuest(id)).sort((a, b) => a - b);
  for (const id of ids) {
    const zone = getQuest(id)?.zone || "Other";
    zones.set(zone, [...(zones.get(zone) || []), id]);
  }
  return zones;
}

/** The quest the right page reads: the one chosen if it is still in the log, else the first. */
function shownQuest(zones: Map<string, number[]>): number | null {
  const all = [...zones.values()].flat();
  const chosen = getSelectedQuestId();
  if (chosen !== null && all.includes(chosen)) return chosen;
  const first = all[0] ?? null;
  setSelectedQuestId(first);
  return first;
}

function render(): void {
  const left = byId("quest-log-left");
  const right = byId("quest-log-right");
  const count = byId("quest-log-count");
  if (!left || !right) return;
  const zones = questsByZone();
  const total = [...zones.values()].reduce((n, list) => n + list.length, 0);
  if (count) count.textContent = total === 1 ? "1 quest" : `${total} quests`;
  const shown = shownQuest(zones);
  renderList(left, zones, shown);
  renderPage(right, shown);
}

// ------------------------------------------------------------ left page: the list

function renderList(left: HTMLElement, zones: Map<string, number[]>, shown: number | null): void {
  const keepScroll = left.scrollTop;
  left.innerHTML = "";
  if (zones.size === 0) {
    const empty = el("div", "ql-empty ui");
    empty.appendChild(el("div", "ql-empty-title ui", "No quests yet"));
    empty.appendChild(el("div", "ql-empty-text ui", "Townsfolk with a quest for you have a gold ! over their heads."));
    left.appendChild(empty);
    return;
  }
  for (const [zone, ids] of zones) {
    const shut = folded.has(zone);
    const head = el("button", "ql-zone ui" + (shut ? " shut" : ""));
    head.type = "button";
    head.appendChild(el("span", "ql-zone-chevron ui"));
    head.appendChild(el("span", "ql-zone-name ui", zone));
    head.appendChild(el("span", "ql-zone-count ui", String(ids.length)));
    head.addEventListener("click", () => {
      if (folded.has(zone)) folded.delete(zone);
      else folded.add(zone);
      render();
    });
    left.appendChild(head);
    if (shut) continue;
    for (const id of ids) left.appendChild(listRow(id, id === shown));
  }
  left.scrollTop = keepScroll;
}

function listRow(id: number, selected: boolean): HTMLElement {
  const quest = getQuest(id)!;
  const entry = getEntry(id);
  const ready = entry?.state === "ready";
  const row = el("div", "ql-row ui" + (selected ? " selected" : "") + (ready ? " ready" : ""));
  row.tabIndex = 0;

  const track = el("button", "ql-track ui" + (isTracked(id) ? " on" : ""));
  track.type = "button";
  track.title = isTracked(id) ? "Shown on screen. Click to hide." : "Click to show on screen.";
  track.setAttribute("aria-pressed", String(isTracked(id)));
  track.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleTracked(id);
    render();
  });
  row.appendChild(track);

  row.appendChild(el("span", "ql-level ui", String(quest.quest_level || 1)));
  row.appendChild(el("span", "ql-name ui", quest.name));

  if (ready) {
    const done = el("img", "ql-ready ui");
    done.src = READY_PICTURE;
    done.alt = "Ready to turn in";
    done.title = "Ready to turn in";
    row.appendChild(done);
  } else {
    const rows = objectiveRows(id);
    if (rows.length) {
      const have = rows.reduce((n, r) => n + r.count, 0);
      const need = rows.reduce((n, r) => n + r.required, 0);
      row.appendChild(el("span", "ql-progress ui", `${have}/${need}`));
    }
  }

  const choose = () => {
    setSelectedQuestId(id);
    render();
  };
  row.addEventListener("click", choose);
  row.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose();
    }
  });
  return row;
}

// ------------------------------------------------------------ right page: the quest

function renderPage(right: HTMLElement, id: number | null): void {
  right.innerHTML = "";
  const quest = id === null ? undefined : getQuest(id);
  if (id === null || !quest) {
    right.appendChild(el("div", "ql-page-empty ui", "Choose a quest on the left to read it here."));
    return;
  }
  const entry = getEntry(id);
  const ready = entry?.state === "ready";

  const scroll = el("div", "ql-scroll ui");
  scroll.appendChild(el("div", "ql-title ui", quest.name));
  const meta = [`Level ${quest.quest_level || 1}`, quest.zone].filter(Boolean).join("  ·  ");
  scroll.appendChild(el("div", "ql-meta ui", meta));

  if (ready) {
    const banner = el("div", "ql-banner ui");
    const pic = el("img", "ui");
    pic.src = READY_PICTURE;
    pic.alt = "";
    banner.appendChild(pic);
    banner.appendChild(el("span", "ui", "Ready to turn in"));
    scroll.appendChild(banner);
  }

  if (quest.description) scroll.appendChild(el("div", "ql-text ui", quest.description));

  const rows = objectiveRows(id);
  if (rows.length) {
    scroll.appendChild(el("div", "ql-heading ui", "Objectives"));
    const list = el("div", "ql-objectives ui");
    for (const r of rows) {
      const line = el("div", "ql-objective ui" + (r.done ? " done" : ""));
      const top = el("div", "ql-objective-top ui");
      top.appendChild(el("span", "ql-check ui"));
      top.appendChild(el("span", "ql-objective-label ui", r.label));
      top.appendChild(el("span", "ql-objective-count ui", `${r.count}/${r.required}`));
      line.appendChild(top);
      if (r.required > 1) {
        const bar = el("div", "ql-bar ui");
        const fill = el("div", "ql-bar-fill ui");
        fill.style.width = `${Math.round((r.count / r.required) * 100)}%`;
        bar.appendChild(fill);
        line.appendChild(bar);
      }
      list.appendChild(line);
    }
    scroll.appendChild(list);
  }

  const guaranteed = (quest.rewards || []).filter((r) => !r.is_choice);
  const choices = (quest.rewards || []).filter((r) => r.is_choice);
  const coins = coinParts(Number(quest.copper_reward) || 0);
  if (guaranteed.length || choices.length || quest.xp_reward > 0 || coins.length) {
    scroll.appendChild(el("div", "ql-heading ui", "Rewards"));
    if (choices.length) {
      scroll.appendChild(el("div", "ql-reward-note ui", "Choose one of:"));
      const row = el("div", "quest-rewards-row ui");
      for (const reward of choices) row.appendChild(makeRewardSlot(reward.item_name, reward.quantity, { item: reward.item }));
      scroll.appendChild(row);
    }
    if (guaranteed.length) {
      scroll.appendChild(el("div", "ql-reward-note ui", choices.length ? "You will also receive:" : "You will receive:"));
      const row = el("div", "quest-rewards-row ui");
      for (const reward of guaranteed) row.appendChild(makeRewardSlot(reward.item_name, reward.quantity, { item: reward.item }));
      scroll.appendChild(row);
    }
    if (quest.xp_reward > 0 || coins.length) {
      const payout = el("div", "ql-payout ui");
      if (quest.xp_reward > 0) payout.appendChild(el("span", "ql-xp ui", `${quest.xp_reward} XP`));
      for (const coin of coins) {
        const wrap = el("span", "quest-coin ui");
        wrap.appendChild(el("span", `currency-icon currency-icon-${coin.cls}`));
        wrap.appendChild(document.createTextNode(String(coin.amount)));
        payout.appendChild(wrap);
      }
      scroll.appendChild(payout);
    }
  }
  right.appendChild(scroll);
  right.appendChild(pageButtons(id));
}

function coinParts(total: number): Array<{ cls: string; amount: number }> {
  const copperTotal = Math.max(0, Math.floor(total));
  if (copperTotal === 0) return [];
  const parts: Array<{ cls: string; amount: number }> = [];
  const gold = Math.floor(copperTotal / 10000);
  const silver = Math.floor((copperTotal % 10000) / 100);
  const copper = copperTotal % 100;
  if (gold > 0) parts.push({ cls: "gold", amount: gold });
  if (silver > 0) parts.push({ cls: "silver", amount: silver });
  if (copper > 0) parts.push({ cls: "copper", amount: copper });
  return parts;
}

function pageButtons(id: number): HTMLElement {
  const buttons = el("div", "quest-buttons ql-buttons ui");
  const track = el("button", "ui", isTracked(id) ? "Untrack" : "Track");
  track.type = "button";
  track.addEventListener("click", () => {
    toggleTracked(id);
    render();
  });
  buttons.appendChild(track);

  const abandon = el("button", "ui danger", "Abandon");
  abandon.type = "button";
  abandon.addEventListener("click", () => {
    if (abandon.dataset.confirm === "1") {
      sendRequest({ type: "QUEST_ABANDON", data: { questId: id } });
      // The next quest in the list is read at once; the server's answer draws the log again.
      setSelectedQuestId(null);
      return;
    }
    abandon.dataset.confirm = "1";
    abandon.textContent = "Really abandon?";
    window.setTimeout(() => {
      if (abandon.isConnected) {
        delete abandon.dataset.confirm;
        abandon.textContent = "Abandon";
      }
    }, 4000);
  });
  buttons.appendChild(abandon);
  return buttons;
}

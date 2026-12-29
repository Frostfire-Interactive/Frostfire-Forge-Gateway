import { sendRequest } from "./socket.js";
import Cache from "./cache.js";
import { coinHtml } from "./coins.js";
import {
  getQuest,
  getEntry,
  cacheQuestDef,
  objectiveLabel,
  makeRewardSlot,
  setLastNpcId,
  getLastNpcId,
  reachOfNpc,
  selfLevel,
  formatNpcText,
  escapeHtml,
  type QuestDef,
} from "./quest.js";
import { talkOpensWindow } from "./npctalk.js";

type FrameMode = "offer" | "incomplete" | "turnin" | "gossip" | null;

const frameState: {
  mode: FrameMode;
  npcId: number | null;
  questId: number | null;
  choiceIndex: number | null;
  canAccept: boolean;
  reason: string | undefined;
  gossip: any[];
} = { mode: null, npcId: null, questId: null, choiceIndex: null, canAccept: false, reason: undefined, gossip: [] };

function container(): HTMLElement | null {
  return document.getElementById("quest-frame-container");
}

function leftEl(): HTMLElement | null {
  return document.getElementById("quest-frame-left");
}

function rightEl(): HTMLElement | null {
  return document.getElementById("quest-frame-right");
}

function hideFrame(): void {
  const el = container();
  if (el) {
    el.style.display = "none";
    el.classList.remove("open");
  }
  const title = document.getElementById("quest-frame-title");
  if (title) title.textContent = "";
  frameState.mode = null;
  frameState.questId = null;
  frameState.choiceIndex = null;
}

function showFrame(): void {
  const el = container();
  if (!el) return;
  // The frame is a transient popup, not a floating-ui panel.
  el.style.display = "flex";
  el.classList.add("open");
}

function paintFrameTitle(text: string): void {
  const title = document.getElementById("quest-frame-title");
  if (title) title.textContent = text;
}

/** The objectives as the quest log lists them: a box that fills in once done, and the count once the quest is taken. */
function objectivesHtml(quest: QuestDef): string {
  const objectives = quest.objectives || [];
  if (objectives.length === 0) return "";
  const entry = getEntry(quest.id);
  const rows = objectives.map((o) => {
    const required = Math.max(1, Number(o.required_count) || 1);
    const count = Math.min(Number(entry?.progress?.[o.id]) || 0, required);
    const done = !!entry && count >= required;
    const bar = entry && required > 1 && !done
      ? `<div class="ql-bar ui"><div class="ql-bar-fill ui" style="width:${Math.round((count / required) * 100)}%"></div></div>`
      : "";
    return `<div class="ql-objective ui${done ? " done" : ""}"><div class="ql-objective-top ui"><span class="ql-check ui"></span>`
      + `<span class="ql-objective-label ui">${escapeHtml(objectiveLabel(o))}</span>`
      + (entry ? `<span class="ql-objective-count ui">${count}/${required}</span>` : "")
      + `</div>${bar}</div>`;
  }).join("");
  return `<div class="ql-heading ui">Objectives</div><div class="ql-objectives ui">${rows}</div>`;
}

/** The rewards under their own heading: the items to choose from, the items given, then the experience and coin. */
function rewardsHtml(quest: QuestDef): string {
  const guaranteed = (quest.rewards || []).filter((r) => !r.is_choice);
  const choices = (quest.rewards || []).filter((r) => r.is_choice);
  const payout = payoutHtml(quest);
  if (choices.length === 0 && guaranteed.length === 0 && !payout) return "";
  let html = `<div class="ql-heading ui">Rewards</div>`;
  if (choices.length > 0) {
    html += `<div class="ql-reward-note ui">Choose one of:</div><div class="quest-rewards-row ui" id="quest-choice-row"></div>`;
  }
  if (guaranteed.length > 0) {
    html += `<div class="ql-reward-note ui">${choices.length > 0 ? "You will also receive:" : "You will receive:"}</div><div class="quest-rewards-row ui" id="quest-guaranteed-row"></div>`;
  }
  return html + payout;
}

export { coinHtml };

function payoutHtml(quest: QuestDef): string {
  const coins = coinHtml(quest.copper_reward);
  const xp = quest.xp_reward > 0 ? `<span>${quest.xp_reward} XP</span>` : "";
  if (!xp && !coins) return "";
  return `<div class="ql-payout ui">${xp}${coins}</div>`;
}

function footHtml(payout: string, buttons: Array<{ id: string; label: string; disabled?: boolean; danger?: boolean }>): string {
  return `<div class="quest-foot ui">${payout}${buttonsHtml(buttons)}</div>`;
}

/**
 * A quest read on one wide page: the NPC's words, the objectives and the rewards scroll together, with a note (why it
 * cannot be taken) under them, and the buttons stay at the foot.
 */
function renderQuestPage(text: string, quest: QuestDef, note: string, buttons: Array<{ id: string; label: string; disabled?: boolean; danger?: boolean }>): void {
  const left = leftEl();
  const right = rightEl();
  if (!left || !right) return;
  right.innerHTML = "";
  right.style.display = "none";
  left.innerHTML = `<div class="quest-scroll ui"><div class="quest-text ui">${escapeHtml(text)}</div>`
    + objectivesHtml(quest) + rewardsHtml(quest) + note + `</div>` + footHtml("", buttons);
}

function mountRewardSlots(quest: QuestDef, mode: FrameMode): void {
  const guaranteed = (quest.rewards || []).filter((r) => !r.is_choice);
  const choices = (quest.rewards || []).filter((r) => r.is_choice);
  const choiceRow = document.getElementById("quest-choice-row");
  if (choiceRow) {
    choices.forEach((reward, index) => {
      const slot = makeRewardSlot(reward.item_name, reward.quantity, {
        item: reward.item,
        choice: true,
        selected: frameState.choiceIndex === index,
        onClick: mode === "turnin" ? () => {
          frameState.choiceIndex = index;
          openTurnIn(frameState.npcId, quest);
        } : undefined,
      });
      choiceRow.appendChild(slot);
    });
  }
  const guaranteedRow = document.getElementById("quest-guaranteed-row");
  if (guaranteedRow) {
    for (const reward of guaranteed) {
      guaranteedRow.appendChild(makeRewardSlot(reward.item_name, reward.quantity, { item: reward.item }));
    }
  }
}

function buttonsHtml(buttons: Array<{ id: string; label: string; disabled?: boolean; danger?: boolean }>): string {
  return `<div class="quest-buttons ui">` + buttons.map((b) => `<button type="button" id="${b.id}" class="ui${b.danger ? " danger" : ""}"${b.disabled ? " disabled" : ""}>${escapeHtml(b.label)}</button>`).join("") + `</div>`;
}

function closeOtherQuestPanels(): void {
  const log = document.getElementById("quest-log-container");
  if (log) {
    log.style.display = "none";
    log.classList.remove("open");
  }
}

export function openOffer(npcId: number | null, quest: QuestDef, canAccept: boolean, reason?: string): void {
  frameState.mode = "offer";
  frameState.npcId = npcId;
  frameState.questId = quest.id;
  frameState.choiceIndex = null;
  frameState.canAccept = canAccept;
  frameState.reason = reason;
  const left = leftEl();
  const right = rightEl();
  if (!left || !right) return;
  closeOtherQuestPanels();
  paintFrameTitle(quest.name);
  const reasonNote = !canAccept && reason
    ? `<div class="quest-note ui">${escapeHtml(reason === "level_too_low" ? "You are not high enough level for this quest."
      : reason === "missing_prerequisite" ? "Complete the previous quest first."
      : reason === "log_full" ? "Your quest log is full."
      : reason === "daily_not_reset" ? "This daily quest is not available yet."
      : "You cannot accept this quest right now.")}</div>`
    : "";
  const buttons = [
    { id: "quest-decline-btn", label: "Decline", danger: true },
    { id: "quest-accept-btn", label: "Accept", disabled: !canAccept },
  ] as Array<{ id: string; label: string; disabled?: boolean; danger?: boolean }>;
  renderQuestPage(quest.offer_text, quest, reasonNote, buttons);
  mountRewardSlots(quest, "offer");
  document.getElementById("quest-accept-btn")?.addEventListener("click", () => {
    if (npcId === null || npcId === undefined) return;
    sendRequest({ type: "QUEST_ACCEPT", data: { npcId, questId: quest.id } });
  });
  document.getElementById("quest-decline-btn")?.addEventListener("click", () => {
    sendRequest({ type: "QUEST_DECLINE", data: { npcId, questId: quest.id } });
    hideFrame();
  });
  showFrame();
}

export function openIncomplete(npcId: number | null, quest: QuestDef): void {
  frameState.mode = "incomplete";
  frameState.npcId = npcId;
  frameState.questId = quest.id;
  frameState.choiceIndex = null;
  const left = leftEl();
  const right = rightEl();
  if (!left || !right) return;
  closeOtherQuestPanels();
  paintFrameTitle(quest.name);
  const buttons = [{ id: "quest-close-btn", label: "Close" }] as Array<{ id: string; label: string; disabled?: boolean; danger?: boolean }>;
  renderQuestPage(quest.progress_text, quest, "", buttons);
  mountRewardSlots(quest, "incomplete");
  document.getElementById("quest-close-btn")?.addEventListener("click", () => hideFrame());
  showFrame();
}

export function openTurnIn(npcId: number | null, quest: QuestDef): void {
  frameState.mode = "turnin";
  frameState.npcId = npcId;
  frameState.questId = quest.id;
  const choices = (quest.rewards || []).filter((r) => r.is_choice);
  // Keep a valid pick across re-renders (clicking a choice re-opens the frame).
  if (frameState.choiceIndex === null || frameState.choiceIndex === undefined || frameState.choiceIndex < 0 || frameState.choiceIndex >= choices.length) {
    frameState.choiceIndex = null;
  }
  const left = leftEl();
  const right = rightEl();
  if (!left || !right) return;
  closeOtherQuestPanels();
  paintFrameTitle(quest.name);
  const needsChoice = choices.length > 0;
  const ready = !needsChoice || frameState.choiceIndex !== null;
  const buttons = [
    { id: "quest-cancel-btn", label: "Cancel", danger: true },
    { id: "quest-complete-btn", label: "Complete", disabled: !ready },
  ] as Array<{ id: string; label: string; disabled?: boolean; danger?: boolean }>;
  renderQuestPage(quest.completion_text, quest, needsChoice && !ready ? `<div class="quest-note ui">Choose a reward to complete the quest.</div>` : "", buttons);
  mountRewardSlots(quest, "turnin");
  document.getElementById("quest-complete-btn")?.addEventListener("click", () => {
    if (npcId === null || npcId === undefined) return;
    const data: any = { npcId, questId: quest.id };
    if (frameState.choiceIndex !== null && frameState.choiceIndex !== undefined) {
      data.rewardChoiceIndex = frameState.choiceIndex;
    }
    sendRequest({ type: "QUEST_TURN_IN", data });
  });
  document.getElementById("quest-cancel-btn")?.addEventListener("click", () => hideFrame());
  showFrame();
}

export function openGossip(npcId: number, name: string | null, gossipText: string | null, quests: any[], vendor = false, innkeeper = false, trainer = false): void {
  frameState.mode = "gossip";
  frameState.npcId = npcId;
  frameState.questId = null;
  const level = selfLevel();
  frameState.gossip = Array.isArray(quests)
    ? quests.filter((offer: any) => Number(offer?.requiredLevel || 0) <= level && offer?.reason !== "missing_prerequisite")
    : [];
  setLastNpcId(npcId);
  const left = leftEl();
  const right = rightEl();
  if (!left || !right) return;
  closeOtherQuestPanels();
  paintFrameTitle(name || "Stranger");
  const markerIcon = (marker: string): string => {
    if (marker === "ready") return '<img class="quest-marker-icon ui" src="/img/ui/ui-quest-complete.png" alt="?"> ';
    if (marker === "available") return '<img class="quest-marker-icon ui" src="/img/ui/ui-quest-available.png" alt="!"> ';
    if (marker === "in_progress") return '<img class="quest-marker-icon grey ui" src="/img/ui/ui-quest-complete.png" alt="?"> ';
    return '<img class="quest-marker-icon grey ui" src="/img/ui/ui-quest-available.png" alt="!"> ';
  };
  left.innerHTML = `<div class="quest-scroll ui"><div class="quest-text ui">${escapeHtml(formatNpcText(gossipText || ""))}</div>` + (
    frameState.gossip.length > 0
      ? frameState.gossip.map((offer: any) => `<div class="quest-gossip-row ui" data-quest-id="${offer.questId}">${markerIcon(offer.marker)}${escapeHtml(offer.name)}</div>`).join("")
      : ""
  ) + (
    // A vendor's goods are one more thing to talk about, under its quests.
    vendor ? `<div class="quest-gossip-row quest-gossip-vendor ui"><span class="currency-icon currency-icon-gold"></span> Browse goods</div>` : ""
  ) + (
    // An innkeeper's inn can be made the player's home, where their home item takes them.
    innkeeper ? `<div class="quest-gossip-row quest-gossip-inn ui">Make this inn your home</div>` : ""
  ) + (
    trainer ? `<div class="quest-gossip-row quest-gossip-trainer ui">Train me</div>` : ""
  ) + `</div>` + footHtml("", [{ id: "quest-gossip-close-btn", label: "Goodbye" }]);
  right.innerHTML = "";
  right.style.display = "none";
  left.querySelectorAll(".quest-gossip-row").forEach((row) => {
    row.addEventListener("click", () => {
      if (row.classList.contains("quest-gossip-vendor")) {
        hideFrame();
        sendRequest({ type: "VENDOR_OPEN", data: { npcId } });
        return;
      }
      if (row.classList.contains("quest-gossip-inn")) {
        confirmHome(npcId);
        return;
      }
      if (row.classList.contains("quest-gossip-trainer")) {
        hideFrame();
        sendRequest({ type: "TRAINER_OPEN", data: { npcId } });
        return;
      }
      const questId = Number((row as HTMLElement).dataset.questId);
      if (!Number.isFinite(questId)) return;
      sendRequest({ type: "QUEST_SELECT", data: { npcId, questId } });
    });
  });
  document.getElementById("quest-gossip-close-btn")?.addEventListener("click", () => hideFrame());
  showFrame();
}

/** Asks before an inn becomes the player's home: from then on their home item brings them back to it. */
function confirmHome(npcId: number): void {
  const left = leftEl();
  if (!left) return;
  // The innkeeper's name is who they are, not where the inn is: the question names no place.
  const question = "Make this inn your home? Your home item will bring you back here.";
  left.innerHTML = `<div class="quest-scroll ui"><div class="quest-text ui">${escapeHtml(question)}</div></div>`
    + footHtml("", [{ id: "quest-home-yes-btn", label: "Make it my home" }, { id: "quest-home-no-btn", label: "Never mind" }]);
  document.getElementById("quest-home-yes-btn")?.addEventListener("click", () => {
    hideFrame();
    sendRequest({ type: "SET_HOME", data: { npcId } });
  });
  document.getElementById("quest-home-no-btn")?.addEventListener("click", () => hideFrame());
}

export function closeQuestFrame(): void {
  hideFrame();
}

/** How much further than the reach to talk a player may stray before the window closes: as far as the server still takes an answer. */
const STRAY = 16;

export function checkFrameProximity(playerX: number, playerY: number): void {
  if (frameState.mode === null || frameState.npcId === null || frameState.npcId === undefined) return;
  const cache = Cache.getInstance();
  const npc = (cache.npcs || []).find((n: any) => Number(n.id) === Number(frameState.npcId));
  if (!npc || npc.hidden) {
    hideFrame();
    return;
  }
  const nx = Number(npc.position?.x);
  const ny = Number(npc.position?.y);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return;
  if (Math.hypot(playerX - nx, playerY - ny) > reachOfNpc() + STRAY) {
    hideFrame();
  }
}

(window as any).updateQuestFrameProximity = checkFrameProximity;

// The offer served its purpose once the quest lands in the log.
export function closeOfferIfAccepted(questId: number): void {
  if (frameState.mode === "offer" && frameState.questId === Number(questId)) {
    hideFrame();
  }
}

// Re-render the open frame from cached state after a progress/entry update.
export function refreshOpenFrame(): void {
  if (frameState.mode === null || frameState.mode === "gossip") return;
  const questId = frameState.questId;
  if (questId === null || questId === undefined) return;
  const quest = getQuest(questId);
  if (!quest) {
    hideFrame();
    return;
  }
  if (frameState.mode === "offer") openOffer(frameState.npcId, quest, frameState.canAccept, frameState.reason);
  else if (frameState.mode === "incomplete") openIncomplete(frameState.npcId, quest);
  else if (frameState.mode === "turnin") openTurnIn(frameState.npcId, quest);
}

// ---- socket entry points (called with dynamic import, mirroring editors)

export function onOffer(data: any): void {
  const quest = data?.quest as QuestDef | undefined;
  if (!quest) return;
  cacheQuestDef(quest);
  setLastNpcId(data?.npcId ?? getLastNpcId());
  if (quest.required_level > selfLevel() || data?.reason === "missing_prerequisite") {
    hideFrame();
    return;
  }
  openOffer(data?.npcId ?? null, quest, data?.canAccept === true, data?.reason);
}

export function onIncomplete(data: any): void {
  const quest = data?.quest as QuestDef | undefined;
  if (!quest) return;
  cacheQuestDef(quest);
  setLastNpcId(data?.npcId ?? getLastNpcId());
  openIncomplete(data?.npcId ?? null, quest);
}

export function onTurnInOffer(data: any): void {
  const quest = data?.quest as QuestDef | undefined;
  if (!quest) return;
  cacheQuestDef(quest);
  setLastNpcId(data?.npcId ?? getLastNpcId());
  frameState.choiceIndex = null;
  openTurnIn(data?.npcId ?? null, quest);
}

export function onGossip(data: any): void {
  const quests = data?.quests || [];
  if (!talkOpensWindow(data)) {
    // No window opens for this talk, so the NPC says its line. With a window it says nothing over its head.
    void import("./npc.js").then((m) => m.advanceNpcGossip(Number(data?.npcId)));
    return;
  }
  openGossip(Number(data?.npcId), data?.name ?? null, data?.gossipText ?? null, quests, data?.vendor === true, data?.innkeeper === true, data?.trainer === true);
}

export function onCompleted(data: any): void {
  hideFrame();
  const nextQuestId = Number(data?.nextQuestId);
  // Chain straight into the next offer WoW-style when the server names one.
  if (Number.isFinite(nextQuestId) && nextQuestId > 0) {
    const npcId = getLastNpcId();
    if (npcId !== null && npcId !== undefined) {
      sendRequest({ type: "QUEST_SELECT", data: { npcId, questId: nextQuestId } });
    }
  }
}

export function onError(data: any): void {
  const message = String(data?.message || "That didn't work.");
  const note = document.createElement("div");
  note.className = "quest-text ui";
  note.style.color = "#a02020";
  note.textContent = message;
  const right = rightEl();
  if (right && frameState.mode !== null) {
    const target = right.querySelector(".quest-scroll") || leftEl()?.querySelector(".quest-scroll") || right;
    target.appendChild(note);
    window.setTimeout(() => note.remove(), 4000);
  }
}

import { cachedPlayerId, sendRequest, getIsLoaded } from './socket.js';
import Cache from "./cache.js";
const cache = Cache.getInstance();
import { overlay } from './ui.js';
import playerEditor from './playereditor.js';
import { openReportDialog } from './report.js';
import { isTrading } from './trade.js';
import { toZoomedPx, zoomOf } from './uiscale.js';
import { canOpenStaffTool } from './stafftools.js';
import { inPartyOf } from "./partytarget.js";
import { hasName } from "./names.js";

/** Most members of any party; the server refuses invitations from a party this size. */
const PARTY_CAP = 20;

const partyContextActions: Record<string, { only_self: boolean, allowed_self: boolean, label: string, handler: (username: string) => void }> = {
  'kick-player': {
    label: 'Kick',
    allowed_self: false,
    only_self: false,
    handler: (username) => {
      sendRequest({
        type: "KICK_PARTY_MEMBER",
        data: { username: username },
      });
    }
  },
  'leave-party': {
    label: 'Leave Party',
    allowed_self: true,
    only_self: true,
    handler: (username) => {
      sendRequest({
        type: "LEAVE_PARTY",
        data: { username: username },
      });
    }
  },
}

const guildContextActions: Record<string, { only_self: boolean, allowed_self: boolean, label: string, handler: (username: string) => void }> = {
  'kick-guild-member': {
    label: 'Kick',
    allowed_self: false,
    only_self: false,
    handler: (username) => {
      sendRequest({
        type: "KICK_GUILD_MEMBER",
        data: { username: username },
      });
    }
  },
  'promote-guild-member': {
    label: 'Promote',
    allowed_self: false,
    only_self: false,
    handler: (username) => sendRequest({ type: "GUILD_PROMOTE", data: { username } }),
  },
  'demote-guild-member': {
    label: 'Demote',
    allowed_self: false,
    only_self: false,
    handler: (username) => sendRequest({ type: "GUILD_DEMOTE", data: { username } }),
  },
  'leave-guild': {
    label: 'Leave Guild',
    allowed_self: true,
    only_self: true,
    handler: (username) => {
      sendRequest({
        type: "LEAVE_GUILD",
        data: null,
      });
    }
  },
}

const contextActions: Record<string, { allowed_self: boolean, staff_tool?: string, label: string, handler: (id: string) => void }> = {
  'inspect-player': {
    label: 'Inspect',
    allowed_self: true,
    handler: (id) => {
      sendRequest({
        type: "INSPECTPLAYER",
        data: { id: id },
      });
    }
  },
  'send-message': {
    label: 'Send Message',
    allowed_self: false,
    handler: (id) => {

      const chatInput = document.getElementById("chat-input") as HTMLInputElement;
      const username = Array.from(cache.players).find(player => player.id === id)?.username;
      if (!username) return;
      chatInput.value = `/w ${username} `;
      chatInput.focus();
    }
  },
  'invite-to-party': {
    label: 'Invite to Party',
    allowed_self: false,
    handler: (id) => {
      sendRequest({
        type: "INVITE_PARTY",
        data: { id: id },
      });
    }
  },
  // Asks them to trade: the window opens for both once they accept.
  'trade-player': {
    label: 'Trade',
    allowed_self: false,
    handler: (id) => {
      sendRequest({
        type: "TRADE_REQUEST",
        data: { id: id },
      });
    }
  },
  'add-friend': {
    label: 'Add Friend',
    allowed_self: false,
    handler: (id) => {
      sendRequest({
        type: "ADD_FRIEND",
        data: { id: id },
      });
    }
  },
  'remove-friend': {
    label: 'Remove Friend',
    allowed_self: false,
    handler: (id) => {
      sendRequest({
        type: "REMOVE_FRIEND",
        data: { id: id },
      });
    }
  },
  'invite-to-guild': {
    label: 'Invite to Guild',
    allowed_self: false,
    handler: (id) => {
      sendRequest({
        type: "INVITE_GUILD",
        data: { id: id },
      });
    }
  },
  // The server keeps the list and holds back what an ignored player says: neither side is told.
  'ignore-player': {
    label: 'Ignore',
    allowed_self: false,
    handler: (id) => {
      sendRequest({
        type: "IGNORE_PLAYER",
        data: { id: id },
      });
    }
  },
  'unignore-player': {
    label: 'Stop Ignoring',
    allowed_self: false,
    handler: (id) => {
      sendRequest({
        type: "UNIGNORE_PLAYER",
        data: { id: id },
      });
    }
  },
  'report-player': {
    label: 'Report Player',
    allowed_self: false,
    handler: (id) => {
      const username = Array.from(cache.players).find(player => player.id === id)?.username;
      if (username) openReportDialog(username);
    }
  },
  'edit-player': {
    label: 'Edit Player Attributes',
    allowed_self: true,
    // Shown only to those the server lets open the player editor (STAFF_TOOLS); it checks every editor packet regardless.
    staff_tool: "player_editor",
    handler: (id) => {
      const username = Array.from(cache.players).find(player => player.id === id)?.username;
      playerEditor.open(username || id);
    }
  },
};

function placeMenu(menu: HTMLElement, x: number, y: number): void {
  const width = window.visualViewport?.width || window.innerWidth, height = window.visualViewport?.height || window.innerHeight;
  const margin = 8;
  // Measured on the screen, written in the UI's zoom (uiscale.ts).
  const zoom = zoomOf(menu);
  // (more entries than a small screen is tall: the menu scrolls)
  menu.style.maxHeight = `${toZoomedPx(Math.max(0, height - margin * 2), zoom)}px`;
  menu.style.overflowY = "auto";
  const box = menu.getBoundingClientRect();
  const left = x + box.width + margin > width ? x - box.width : x;
  const top = y + box.height + margin > height ? y - box.height : y;
  menu.style.left = `${toZoomedPx(Math.round(Math.max(margin, Math.min(left, width - box.width - margin))), zoom)}px`;
  menu.style.top = `${toZoomedPx(Math.round(Math.max(margin, Math.min(top, height - box.height - margin))), zoom)}px`;
}

function createPartyContextMenu(event: MouseEvent, username: string) {
  if (!getIsLoaded()) return;
  document.getElementById("context-menu")?.remove();

  const contextMenu = document.createElement("div");
  contextMenu.id = 'context-menu';

  contextMenu.dataset.username = username.toLowerCase();
  const ul = document.createElement("ul");
  const currentPlayer = Array.from(cache.players).find(player => player.id === cachedPlayerId);
  const isSelf = currentPlayer?.username.toLowerCase() === username.toLowerCase();
  Object.entries(partyContextActions).forEach(([action, { label, handler, only_self, allowed_self }]) => {
    if (only_self && !isSelf) return;
    if (!allowed_self && isSelf) return;

    const li = document.createElement("li");
    li.id = `context-${action}`;
    li.innerText = label;

    li.onclick = (e) => {
      e.stopPropagation();
      handler(username);
      contextMenu.remove();
    };

    ul.appendChild(li);
  });

  contextMenu.appendChild(ul);
  overlay.appendChild(contextMenu);
  placeMenu(contextMenu, event.clientX, event.clientY);
  document.addEventListener("click", () => contextMenu.remove(), { once: true });
}

function createGuildContextMenu(event: MouseEvent, username: string) {
  if (!getIsLoaded()) return;
  document.getElementById("context-menu")?.remove();

  const contextMenu = document.createElement("div");
  contextMenu.id = 'context-menu';

  contextMenu.dataset.username = username.toLowerCase();
  const ul = document.createElement("ul");
  const currentPlayer = Array.from(cache.players).find(player => player.id === cachedPlayerId);
  const isSelf = currentPlayer?.username.toLowerCase() === username.toLowerCase();

  const isLeader = currentPlayer?.guild?.length > 0
    && currentPlayer?.guild?.[0]?.toLowerCase() === currentPlayer?.username?.toLowerCase();

  if (isLeader && isSelf) return;

  Object.entries(guildContextActions).forEach(([action, { label, handler, only_self, allowed_self }]) => {
    if (only_self && !isSelf) return;
    if (!allowed_self && isSelf) return;

    if (action === 'kick-guild-member' && !isLeader) return;

    const li = document.createElement("li");
    li.id = `context-${action}`;
    li.innerText = label;

    li.onclick = (e) => {
      e.stopPropagation();
      handler(username);
      contextMenu.remove();
    };

    ul.appendChild(li);
  });

  contextMenu.appendChild(ul);
  overlay.appendChild(contextMenu);
  placeMenu(contextMenu, event.clientX, event.clientY);
  document.addEventListener("click", () => contextMenu.remove(), { once: true });
}

function createContextMenu(event: MouseEvent, id: string) {
  if (!getIsLoaded()) return;
  document.getElementById("context-menu")?.remove();

  const contextMenu = document.createElement("div");
  contextMenu.id = 'context-menu';

  contextMenu.dataset.id = id;

  const ul = document.createElement("ul");
  const isSelf = id === cachedPlayerId;
  const currentPlayer = Array.from(cache.players).find(player => player.id === cachedPlayerId);
  const targetedPlayer = Array.from(cache.players).find(player => player.id === id);
  const isFriend = hasName(currentPlayer?.friends, targetedPlayer?.username);
  const isInParty = inPartyOf(currentPlayer, targetedPlayer?.username);
  const isInGuild = hasName(currentPlayer?.guild, targetedPlayer?.username);
  const isIgnored = cache.ignored.has(String(targetedPlayer?.username ?? "").toLowerCase());

  Object.entries(contextActions).forEach(([action, { label, handler, allowed_self, staff_tool }]) => {
    if (!allowed_self && isSelf) return;

    if (staff_tool && !canOpenStaffTool(staff_tool)) return;

    if (action === 'invite-to-party' && isInParty) return;
    // A full party (the server's PARTY_CAP) cannot invite anyone.
    if (action === 'invite-to-party' && (currentPlayer?.party?.length ?? 0) >= PARTY_CAP) return;

    if (action === 'invite-to-guild' && isInGuild) return;

    // One trade at a time: not offered while the window is open.
    if (action === 'trade-player' && isTrading()) return;

    if (action === 'add-friend' && isFriend) return;

    if (action === 'remove-friend' && !isFriend) return;

    // Admins ignore nobody and are ignored by nobody: the server refuses both, so neither is offered.
    if (action === 'ignore-player' && (isIgnored || currentPlayer?.isAdmin || targetedPlayer?.isAdmin)) return;

    if (action === 'unignore-player' && !isIgnored) return;

    const li = document.createElement("li");
    li.id = `context-${action}`;
    li.innerText = label;

    li.onclick = (e) => {
      e.stopPropagation();
      handler(id);
      contextMenu.remove();
    };

    ul.appendChild(li);
  });

  contextMenu.appendChild(ul);
  overlay.appendChild(contextMenu);
  placeMenu(contextMenu, event.clientX, event.clientY);

  document.addEventListener("click", () => contextMenu.remove(), { once: true });
}

/** The menu of an NPC in the world, for those the server lets open the NPC editor (STAFF_TOOLS); it checks every save regardless. */
function createNpcContextMenu(event: MouseEvent, id: number) {
  if (!getIsLoaded()) return;
  document.getElementById("context-menu")?.remove();
  // Loaded while the menu is open, so the click itself opens the window: a browser blocks one opened much later.
  const editor = import("./npceditor.js");

  const contextMenu = document.createElement("div");
  contextMenu.id = 'context-menu';
  const ul = document.createElement("ul");
  const li = document.createElement("li");
  li.id = "context-edit-npc";
  li.innerText = "Edit NPC";
  li.onclick = (e) => {
    e.stopPropagation();
    void editor.then((module) => module.default.open(id));
    contextMenu.remove();
  };
  ul.appendChild(li);
  contextMenu.appendChild(ul);
  overlay.appendChild(contextMenu);
  placeMenu(contextMenu, event.clientX, event.clientY);
  document.addEventListener("click", () => contextMenu.remove(), { once: true });
}

/** A menu at a point of the screen, one line for each thing there is to pick. */
function createChoiceMenu(at: { x: number; y: number }, choices: Array<{ label: string; pick: () => void }>) {
  if (!getIsLoaded()) return;
  document.getElementById("context-menu")?.remove();

  const contextMenu = document.createElement("div");
  contextMenu.id = 'context-menu';
  const ul = document.createElement("ul");
  for (const { label, pick } of choices) {
    const li = document.createElement("li");
    li.innerText = label;
    li.onclick = (e) => {
      e.stopPropagation();
      pick();
      contextMenu.remove();
    };
    ul.appendChild(li);
  }
  contextMenu.appendChild(ul);
  overlay.appendChild(contextMenu);
  placeMenu(contextMenu, at.x, at.y);
  document.addEventListener("click", () => contextMenu.remove(), { once: true });
}

function createFriendContextMenu(event: MouseEvent, username: string) {
  if (!getIsLoaded()) return;
  document.getElementById("context-menu")?.remove();

  const contextMenu = document.createElement("div");
  contextMenu.id = 'context-menu';

  contextMenu.dataset.username = username.toLowerCase();
  const ul = document.createElement("ul");

  const li = document.createElement("li");
  li.innerText = "Remove Friend";
  li.onclick = (e) => {
    e.stopPropagation();
    sendRequest({
      type: "REMOVE_FRIEND",
      data: { username },
    });
    contextMenu.remove();
  };
  ul.appendChild(li);

  // Ignoring a friend ends the friendship on both sides: the server does both.
  const ignore = document.createElement("li");
  ignore.innerText = "Ignore";
  ignore.onclick = (e) => {
    e.stopPropagation();
    sendRequest({
      type: "IGNORE_PLAYER",
      data: { username },
    });
    contextMenu.remove();
  };
  ul.appendChild(ignore);

  contextMenu.appendChild(ul);
  overlay.appendChild(contextMenu);
  placeMenu(contextMenu, event.clientX, event.clientY);
  document.addEventListener("click", () => contextMenu.remove(), { once: true });
}

/** The menu on a name in the list of who is ignored. */
function createIgnoredContextMenu(event: MouseEvent, username: string) {
  if (!getIsLoaded()) return;
  document.getElementById("context-menu")?.remove();

  const contextMenu = document.createElement("div");
  contextMenu.id = 'context-menu';
  contextMenu.dataset.username = username.toLowerCase();

  const ul = document.createElement("ul");
  const li = document.createElement("li");
  li.innerText = "Stop Ignoring";
  li.onclick = (e) => {
    e.stopPropagation();
    sendRequest({
      type: "UNIGNORE_PLAYER",
      data: { username },
    });
    contextMenu.remove();
  };
  ul.appendChild(li);

  contextMenu.appendChild(ul);
  overlay.appendChild(contextMenu);
  placeMenu(contextMenu, event.clientX, event.clientY);
  document.addEventListener("click", () => contextMenu.remove(), { once: true });
}

export { partyContextActions, guildContextActions, contextActions, createPartyContextMenu, createGuildContextMenu, createFriendContextMenu, createIgnoredContextMenu, createNpcContextMenu, createChoiceMenu, createContextMenu };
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
import { hasName, sameName } from "./names.js";
import { capital } from "./activityrules.js";
import { dungeonSettingLines, heldDungeonSettings, onDungeonSettingsChange } from "./dungeonsettings.js";

/** Most members of any party; the server refuses invitations from a party this size. */
const PARTY_CAP = 20;

/** `harsh`: it ends or refuses something. Those stand last, apart from the others. */
const partyContextActions: Record<string, { only_self: boolean, allowed_self: boolean, harsh?: boolean, label: string, handler: (username: string) => void }> = {
  'kick-player': {
    label: 'Kick',
    harsh: true,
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
    harsh: true,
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

const guildContextActions: Record<string, { only_self: boolean, allowed_self: boolean, harsh?: boolean, label: string, handler: (username: string) => void }> = {
  'kick-guild-member': {
    label: 'Kick',
    harsh: true,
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
    harsh: true,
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

const contextActions: Record<string, { allowed_self: boolean, harsh?: boolean, staff_tool?: string, label: string, handler: (id: string) => void }> = {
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
  'duel-player': {
    label: 'Request Duel',
    allowed_self: false,
    handler: (id) => {
      sendRequest({
        type: "DUEL_REQUEST",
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
    harsh: true,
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
    harsh: true,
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
    harsh: true,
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

/** `grown`: a menu that is open already stays where it is, and only moves up or left as far as it has to. */
function placeMenu(menu: HTMLElement, x: number, y: number, grown = false): void {
  const width = window.visualViewport?.width || window.innerWidth, height = window.visualViewport?.height || window.innerHeight;
  const margin = 8;
  // Measured on the screen, written in the UI's zoom (uiscale.ts).
  const zoom = zoomOf(menu);
  // (more entries than a small screen is tall: the menu scrolls)
  menu.style.maxHeight = `${toZoomedPx(Math.max(0, height - margin * 2), zoom)}px`;
  menu.style.overflowY = "auto";
  const box = menu.getBoundingClientRect();
  const left = !grown && x + box.width + margin > width ? x - box.width : x;
  const top = !grown && y + box.height + margin > height ? y - box.height : y;
  menu.style.left = `${toZoomedPx(Math.round(Math.max(margin, Math.min(left, width - box.width - margin))), zoom)}px`;
  menu.style.top = `${toZoomedPx(Math.round(Math.max(margin, Math.min(top, height - box.height - margin))), zoom)}px`;
}

interface MenuEntry { action?: string; label: string; harsh?: boolean; staff?: boolean; run: () => void }

/** Opens the menu at a point of the screen, in place of one already open: who or what it is about on top, then its entries,
 *  the harsh ones and the staff's tools each apart from the rest. Nothing opens without an entry. `own`: the player's own
 *  menu, which has the settings for dungeons and raids as well. */
function openMenu(at: { x: number; y: number }, title: string, entries: MenuEntry[], own = false): void {
  if (!getIsLoaded()) return;
  document.getElementById("context-menu")?.remove();
  const settings = own ? settingsList() : null;
  if (!entries.length && !settings) return;

  const menu = document.createElement("div");
  menu.id = "context-menu";
  if (title) {
    const name = document.createElement("div");
    name.className = "context-title";
    name.innerText = title;
    menu.appendChild(name);
  }
  for (const group of [entries.filter((e) => !e.harsh && !e.staff), null, entries.filter((e) => e.harsh), entries.filter((e) => e.staff)]) {
    if (!group) {
      if (settings) menu.appendChild(settings);
      continue;
    }
    if (!group.length) continue;
    const ul = document.createElement("ul");
    for (const { action, label, harsh, run } of group) {
      const li = document.createElement("li");
      if (action) li.id = `context-${action}`;
      if (harsh) li.className = "harsh";
      li.innerText = label;
      li.onclick = (e) => {
        e.stopPropagation();
        run();
        menu.remove();
      };
      ul.appendChild(li);
    }
    menu.appendChild(ul);
  }
  overlay.appendChild(menu);
  placeMenu(menu, at.x, at.y);
  document.addEventListener("click", () => menu.remove(), { once: true });
}

const pointOf = (event: MouseEvent) => ({ x: event.clientX, y: event.clientY });
/** What the player sets for dungeons and raids, in every menu about themselves: a line each, whose choices open under it.
 *  The menu stays open, and its lines follow what the server says is set. Null when there is nothing to set. */
function settingsList(): HTMLElement | null {
  const list = document.createElement("ul");
  let open = "";
  const add = (label: string, click: () => void): HTMLLIElement => {
    const li = document.createElement("li");
    li.innerText = label;
    li.onclick = (e) => {
      e.stopPropagation();
      click();
    };
    list.appendChild(li);
    return li;
  };
  const draw = (): void => {
    list.replaceChildren();
    for (const { key, label, disabled, choices } of dungeonSettingLines(heldDungeonSettings(), (data) => sendRequest({ type: "DUNGEON_SETTINGS_SET", data }))) {
      const show = (which: string) => {
        open = which;
        draw();
      };
      const line = add(label, () => { if (!disabled) show(open === key ? "" : key); });
      if (disabled) {
        line.ariaDisabled = "true";
        continue;
      }
      line.className = "context-setting";
      line.ariaExpanded = String(open === key);
      if (open !== key) continue;
      for (const { label: name, checked, run } of choices) {
        const choice = add(name, () => {
          run();
          show("");
        });
        choice.className = "context-choice";
        if (checked) choice.ariaCurrent = "true";
      }
    }
    const menu = list.parentElement;
    if (!menu?.isConnected) return;
    const { left, top } = menu.getBoundingClientRect();
    placeMenu(menu, left, top, true);
  };
  draw();
  onDungeonSettingsChange(() => { if (list.isConnected) draw(); });
  return list.childElementCount ? list : null;
}
const selfPlayer = () => Array.from(cache.players).find(player => player.id === cachedPlayerId);

function createPartyContextMenu(event: MouseEvent, username: string) {
  const own = selfPlayer()?.username, isSelf = sameName(own, username), leads = sameName(own, cache.partyLeader);
  // (only the leader may kick)
  openMenu(pointOf(event), capital(username), Object.entries(partyContextActions)
    .filter(([action, { only_self, allowed_self }]) => (isSelf ? allowed_self : !only_self) && (action !== 'kick-player' || leads))
    .map(([action, { label, harsh, handler }]) => ({ action, label, harsh, run: () => handler(username) })), isSelf);
}

function createGuildContextMenu(event: MouseEvent, username: string) {
  const currentPlayer = selfPlayer();
  const isSelf = sameName(currentPlayer?.username, username);
  const isLeader = sameName(currentPlayer?.guild?.[0], currentPlayer?.username);
  if (isLeader && isSelf) return;

  openMenu(pointOf(event), capital(username), Object.entries(guildContextActions)
    .filter(([action, { only_self, allowed_self }]) => (isSelf ? allowed_self : !only_self) && (action !== 'kick-guild-member' || isLeader))
    .map(([action, { label, harsh, handler }]) => ({ action, label, harsh, run: () => handler(username) })));
}

function createContextMenu(event: MouseEvent, id: string) {
  const isSelf = id === cachedPlayerId;
  const currentPlayer = selfPlayer();
  const targetedPlayer = Array.from(cache.players).find(player => player.id === id);
  const isFriend = hasName(currentPlayer?.friends, targetedPlayer?.username);
  const isInParty = inPartyOf(currentPlayer, targetedPlayer?.username);
  const isInGuild = hasName(currentPlayer?.guild, targetedPlayer?.username);
  const isIgnored = cache.ignored.has(String(targetedPlayer?.username ?? "").toLowerCase());

  const entries: MenuEntry[] = [];
  Object.entries(contextActions).forEach(([action, { label, handler, allowed_self, harsh, staff_tool }]) => {
    if (!allowed_self && isSelf) return;

    if (staff_tool && !canOpenStaffTool(staff_tool)) return;

    if (action === 'invite-to-party' && isInParty) return;
    // A full party (the server's PARTY_CAP) cannot invite anyone.
    if (action === 'invite-to-party' && (currentPlayer?.party?.length ?? 0) >= PARTY_CAP) return;

    if (action === 'invite-to-guild' && isInGuild) return;

    // One trade at a time: not offered while the window is open.
    if (action === 'trade-player' && isTrading()) return;

    // No duel option from the moment one counts down until it is over, nor against the dead.
    if (action === 'duel-player' && (cache.duel || targetedPlayer?.isDead || targetedPlayer?.isGhost)) return;

    if (action === 'add-friend' && isFriend) return;

    if (action === 'remove-friend' && !isFriend) return;

    // Admins ignore nobody and are ignored by nobody: the server refuses both, so neither is offered.
    if (action === 'ignore-player' && (isIgnored || currentPlayer?.isAdmin || targetedPlayer?.isAdmin)) return;

    if (action === 'unignore-player' && !isIgnored) return;

    entries.push({ action, label, harsh, staff: !!staff_tool, run: () => handler(id) });
  });
  openMenu(pointOf(event), targetedPlayer?.isGuest ? "Guest" : capital(String(targetedPlayer?.username ?? "")), entries, isSelf);
}

/** The menu of an NPC in the world, for those the server lets open the NPC editor (STAFF_TOOLS); it checks every save regardless. */
function createNpcContextMenu(event: MouseEvent, id: number) {
  // Loaded while the menu is open, so the click itself opens the window: a browser blocks one opened much later.
  const editor = import("./npceditor.js");
  openMenu(pointOf(event), String(cache.npcs.find((npc) => npc.id === id)?.name ?? ""), [
    { action: "edit-npc", label: "Edit NPC", staff: true, run: () => { void editor.then((module) => module.default.open(id)); } },
  ]);
}

/** A menu at a point of the screen, one line for each thing there is to pick. */
function createChoiceMenu(at: { x: number; y: number }, choices: Array<{ label: string; pick: () => void }>) {
  openMenu(at, "", choices.map(({ label, pick }) => ({ label, run: pick })));
}

function createFriendContextMenu(event: MouseEvent, username: string) {
  openMenu(pointOf(event), capital(username), [
    { label: "Remove Friend", harsh: true, run: () => sendRequest({ type: "REMOVE_FRIEND", data: { username } }) },
    // Ignoring a friend ends the friendship on both sides: the server does both.
    { label: "Ignore", harsh: true, run: () => sendRequest({ type: "IGNORE_PLAYER", data: { username } }) },
  ]);
}

/** The menu on a name in the list of who is ignored. */
function createIgnoredContextMenu(event: MouseEvent, username: string) {
  openMenu(pointOf(event), capital(username), [
    { label: "Stop Ignoring", run: () => sendRequest({ type: "UNIGNORE_PLAYER", data: { username } }) },
  ]);
}

export { partyContextActions, guildContextActions, contextActions, createPartyContextMenu, createGuildContextMenu, createFriendContextMenu, createIgnoredContextMenu, createNpcContextMenu, createChoiceMenu, createContextMenu };
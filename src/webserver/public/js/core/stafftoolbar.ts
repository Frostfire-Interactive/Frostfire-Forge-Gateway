import Cache from "./cache.js";
import { handleCommand } from "./chat.js";
import { cachedPlayerId } from "./socket.js";
import { commandFor, setAllowedStaffTools, staffToolGroups, withClientTools } from "./stafftools.js";
import { icon } from "./toolicons.js";
import { hideItemTooltip, setupTextTooltip } from "./tooltip.js";

const BAR_ID = "staff-toolbar";

function ownUsername(): string | null {
  const self: any = Array.from(Cache.getInstance().players as Iterable<any>).find((player) => player.id === cachedPlayerId);
  return self?.username ?? null;
}

/**
 * The staff bar: a button for each tool the server says this player may open (STAFF_TOOLS), fixed to the middle of the
 * right edge of the screen. A button sends the tool's chat command, so it opens, or closes, as typing the command does,
 * and the server checks it as it does then.
 */
export function showStaffTools(sent: unknown): void {
  const ids = withClientTools(sent);
  const old = document.getElementById(BAR_ID);
  // a tooltip shown for one of its buttons goes with it
  if (old) { hideItemTooltip(); old.remove(); }
  setAllowedStaffTools(ids);
  // No staff bar on a phone or tablet.
  if (window.matchMedia("(hover: none) and (pointer: coarse)").matches) return;
  const groups = staffToolGroups(ids);
  if (!groups.length) return;

  const bar = document.createElement("nav");
  bar.id = BAR_ID;
  // (.ui: a click on it is not a click on the world under it)
  bar.className = "ui";
  bar.setAttribute("aria-label", "Staff tools");

  const tools = document.createElement("div");
  tools.className = "staff-toolbar-tools";
  groups.forEach((group, index) => {
    if (index > 0) {
      const line = document.createElement("div");
      line.className = "staff-toolbar-divider";
      tools.appendChild(line);
    }
    for (const tool of group) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "staff-toolbar-button";
      button.dataset.tool = tool.id;
      button.setAttribute("aria-label", tool.name);
      // the game's tooltip: the tool's name, and the chat command the button sends
      setupTextTooltip(button, () => ({ name: tool.name, type: commandFor(tool, ownUsername()) }));
      button.appendChild(icon(tool.icon, 26));
      button.addEventListener("click", () => {
        // Not left focused: Space and Enter belong to the game again.
        button.blur();
        void handleCommand(commandFor(tool, ownUsername()));
      });
      tools.appendChild(button);
    }
  });
  bar.appendChild(tools);
  document.body.appendChild(bar);
  // Half the height it takes with every button showing; the rest of the buttons scroll.
  bar.style.height = `${Math.round(bar.offsetHeight / 2)}px`;
}

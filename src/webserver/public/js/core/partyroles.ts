import { frameLine, fullLine, rolesByName, type PartyRole } from "./subclasses.js";
import { setupTextTooltip } from "./tooltip.js";

// The subclass and role on each party frame (PARTY_ROLES).

let roles = new Map<string, PartyRole>();

export const roleOf = (username: unknown): PartyRole | undefined => roles.get(String(username ?? "").toLowerCase());

export function setPartyRoles(data: unknown): void {
  roles = rolesByName(data);
  applyPartyRoles();
}

/** Writes the roles on the frames there are now: they come before or after the frames do. */
export function applyPartyRoles(): void {
  for (const frame of document.querySelectorAll<HTMLElement>("#party-container .party-member")) {
    const line = frameLine(roleOf(frame.dataset.username));
    let label = frame.querySelector<HTMLElement>(".party-member-role");
    frame.classList.toggle("has-role", line !== "");
    if (!line) {
      label?.remove();
      continue;
    }
    if (!label) {
      label = document.createElement("div");
      label.className = "party-member-role ui";
      frame.querySelector(".party-member-username")?.after(label);
      // (the line is cut short on a small frame)
      setupTextTooltip(label, () => ({ name: frame.querySelector(".party-member-username")?.textContent ?? "", type: fullLine(roleOf(frame.dataset.username)) }));
    }
    if (label.textContent !== line) label.textContent = line;
  }
}

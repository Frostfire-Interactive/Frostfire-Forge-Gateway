import { rolesByName, type PartyRole } from "./subclasses.js";

// The subclass and role of each member of the party (PARTY_ROLES).

let roles = new Map<string, PartyRole>();

export const roleOf = (username: unknown): PartyRole | undefined => roles.get(String(username ?? "").toLowerCase());

export function setPartyRoles(data: unknown): void {
  roles = rolesByName(data);
}

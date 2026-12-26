// What the server says of the player's subclass (SUBCLASS) and of the party's (PARTY_ROLES), and what the windows make of it.


export interface SubclassOption { id: number; name: string; role: string; description: string }
export interface SubclassInfo {
  className: string; unlockLevel: number; unlocked: boolean;
  current: number | null; prompt: boolean;
  activateSeconds: number; changeCost: number;
  options: SubclassOption[];
}
export interface PartyRole { className: string; subclass: string | null; role: string | null }

export const currentOf = (info: SubclassInfo | null): SubclassOption | null =>
  info?.options.find((option) => option.id === info.current) ?? null;

/** Whether the window opens by itself: when the server starts to ask, not again each time it repeats the question. */
export const opensByItself = (before: SubclassInfo | null, now: SubclassInfo | null): boolean => !!now?.prompt && !before?.prompt;

/** Whether there is a window at all: until the level that unlocks subclasses, and for a class without any, its key does nothing. */
export const hasWindow = (info: SubclassInfo | null): info is SubclassInfo => !!info?.unlocked;

/** What can be done with a subclass: nothing, take it as the first one, or change to it, which is confirmed first when it costs something. */
export function pickOf(info: SubclassInfo, id: number): "current" | "choose" | "change" {
  if (currentOf(info)?.id === id) return "current";
  return currentOf(info) ? "change" : "choose";
}

const joined = (...parts: (string | null | undefined)[]): string => parts.filter(Boolean).join(", ");

/** The party's roles by lower-case name. */
export function rolesByName(data: unknown): Map<string, PartyRole> {
  return new Map(Object.entries(data && typeof data === "object" ? data : {}).filter(([, role]) => role).map(([name, role]) => [name.toLowerCase(), role as PartyRole]));
}

/** A party frame's small line: the subclass and its role, or the class of a member without one. */
export const frameLine = (role: PartyRole | undefined): string => (role ? joined(role.subclass || role.className, role.role) : "");

/** The same in full, for the frame's tooltip. */
export const fullLine = (role: PartyRole | undefined): string => (role ? joined(role.className, role.subclass, role.role) : "");

/** What someone is, as the character window says it ("Cake Baker"); "" when neither packet says. */
export function sheetLine(isOwn: boolean, info: SubclassInfo | null, role: PartyRole | undefined): string {
  const [subclass, own] = isOwn && info ? [currentOf(info)?.name, info.className] : [role?.subclass, role?.className];
  return [subclass, own].filter(Boolean).join(" ");
}

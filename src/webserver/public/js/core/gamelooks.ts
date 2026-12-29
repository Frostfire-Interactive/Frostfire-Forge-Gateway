// The names and colors of the game that the client draws with. They are the server's game settings (GAME_SETTINGS and
// LOGIN_SUCCESS, `looks`), so none is written here: until the server says, an icon is gray and a name is blank.

const COLOR = /^#[0-9a-f]{6}$/i;
const UNSAID = "#8a8f98";

let healer = "";
let icons: Record<string, string> = {};
let kinds: Record<string, string> = {};

const colorsOf = (raw: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {}).filter(([, color]) => typeof color === "string" && COLOR.test(color)));

/** The looks as the server sent them. A server that sends none leaves the last ones. */
export function setGameLooks(raw: any): void {
  if (!raw || typeof raw !== "object") return;
  healer = typeof raw.healerName === "string" ? raw.healerName : "";
  icons = colorsOf(raw.icons);
  kinds = colorsOf(raw.zoneKinds);
}

/** What the NPC that resurrects ghosts at a graveyard is called. */
export const healerName = (): string => healer;

/** The color of a kind of icon on the maps: "dungeon", "raid", "house", "cave", "inn", "merchant" or "group". */
export const iconColor = (kind: string): string => icons[kind] ?? icons.house ?? UNSAID;

/** The kinds of zone that have a color, each with it. */
export const zoneKindColors = (): Record<string, string> => ({ ...kinds });

/** The color a zone is painted in on the world map: its own, else its kind's; none for a kind without one. */
export const zoneColor = (zone: { kind?: string; color?: string }): string | undefined =>
  COLOR.test(zone.color ?? "") ? zone.color : zone.kind && Object.hasOwn(kinds, zone.kind) ? kinds[zone.kind] : undefined;

// The rules of the profession editor (professioneditorbridge.ts and its tabs draw it): what each save sends, the server's
// checks run first here, and where a station is placed. No imports, so the tests load it alone.

/**
 * The editor's parts, in the order they are listed, and the records opened from inside a profession (`inside`), which have
 * no list of their own.
 */
export const KINDS = [
  { id: "professions", label: "Professions", noun: "profession", icon: "book", inside: null },
  { id: "activities", label: "Activities", noun: "activity", plural: "activities", icon: "bolt", inside: null },
  { id: "stations", label: "Stations", noun: "station", icon: "box", inside: null },
  { id: "placement", label: "Placement", noun: "placed station", icon: "pin", inside: null },
  { id: "recipes", label: "Recipes", noun: "recipe", icon: "scroll", inside: "professions" },
  { id: "rules", label: "Rule sets", noun: "rule set", icon: "list", inside: "professions" },
  { id: "areas", label: "Areas and objects", noun: "area or object", icon: "target", inside: "professions" },
] as const;
export type KindId = (typeof KINDS)[number]["id"];

interface Spot { x: number; y: number; station: string }
/** The stations of a map as the server sent them. */
export interface SentStations<K = unknown> { map: string; stations: Spot[]; kinds: K[]; range: number }

const bareMap = (map: string) => map.replace(".json", "").toLowerCase();

/** What the game draws on `map`: the stations as the editor has them (`open`), else as they were `sent`. Null: no change. */
export function stationsToDraw<K>(sent: SentStations<K> | null, open: { map: string; stations: Spot[] } | null, map: string): SentStations<K> | null {
  if (!sent || bareMap(sent.map) !== bareMap(map)) return null;
  return { ...sent, map, stations: open && bareMap(open.map) === bareMap(map) ? open.stations : sent.stations };
}

/** What a new recipe's craft time is filled in with. */
export const NEW_RECIPE_SECONDS = 2;

interface Picture { name: string; image: string | null }
interface Sheet { templateUrl: string | null; imageUrl: string | null }
interface Pictured { sprites?: Picture[]; icons?: Picture[]; itemIcons?: Record<string, string>; character?: { body: Sheet | null; head: Sheet | null } }

/** The editor's data with the pictures read from the asset server at `base`: the engine sends their paths there. */
export function withPictures<T extends Pictured>(data: T, base: string): T {
  const at = <V extends string | null>(url: V) => (url?.startsWith("/") ? base + url : url) as V;
  const full = (pictures?: Picture[]) => pictures?.map((picture) => ({ ...picture, image: at(picture.image) }));
  const sheet = (held: Sheet | null) => held && { ...held, templateUrl: at(held.templateUrl), imageUrl: at(held.imageUrl) };
  return {
    ...data, sprites: full(data.sprites), icons: full(data.icons),
    ...(data.itemIcons && { itemIcons: Object.fromEntries(Object.entries(data.itemIcons).map(([name, url]) => [name, at(url)])) }),
    ...(data.character && { character: { body: sheet(data.character.body), head: sheet(data.character.head) } }),
  };
}

/** How far beside the admin (px) a station is put, so it does not stand on them. */
export const BESIDE = 40;

export interface Limits {
  materialsMax: number; quantityMax: number; coordinateMax: number; toolsMax: number; craftMsMax: number; ranksMax: number;
  stationSizeMin: number; stationSizeMax: number;
  /** Those of rule sets: a recipe gives as much experience at most. */
  rule: { xp: number };
}
export interface StationSpot { x: number; y: number; station: string }

export const COLORS = ["orange", "yellow", "green", "gray"] as const;
export interface Gain { after: number; chance: number; points: number }
export type Gains = Record<(typeof COLORS)[number], Gain>;
export interface Rank { name: string; raise: number; skill: number; level: number; cost: number }
export interface Profession {
  id: number | null; name: string; icon: string | null; description: string; kind: "primary" | "secondary"; start_skill: number; ranks: Rank[]; gains: Gains;
}
/** What the checks ask of the editor's data. */
/** What the skill something needs and gives is made of. */
export type SkillProfession = Pick<Profession, "id" | "name" | "ranks" | "gains">;
export interface Known { professions: Profession[]; stationKinds: Array<{ id: string }>; limits: Limits }

export type Errors = Record<string, string>;

const text = (value: unknown) => String(value ?? "").trim();
const whole = (value: unknown) => Math.trunc(Number(value));
/** A field left empty is no number, not 0. */
const numberOf = (value: unknown) => (value === null || value === undefined || value === "" ? NaN : Number(value));
const isWhole = (value: unknown, min: number, max = Infinity) => Number.isInteger(numberOf(value)) && numberOf(value) >= min && numberOf(value) <= max;
const idOf = (draft: any) => (isWhole(draft?.id, 1) ? Number(draft.id) : null);
const listOf = (value: unknown): any[] => (Array.isArray(value) ? value : []);
const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const professionOf = (known: Known, id: unknown) => (id === null || id === undefined || id === "" ? undefined : known.professions.find((profession) => profession.id === Number(id)));

// --------------------------------------------------------------------- ranks

/** What the skill can be with each rank: those before it and its own, added up. */
export function reach(ranks: Rank[]): number[] {
  let sum = 0;
  return ranks.map((rank) => (sum += Number(rank.raise) || 0));
}

/** The ranks with one moved to another place; as they were when there is no such place. */
export function moveRank<T>(ranks: T[], from: number, to: number): T[] {
  const next = [...ranks];
  if (from < 0 || to < 0 || from >= next.length || to >= next.length) return next;
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

const mostOf = (profession: SkillProfession) => reach(profession.ranks).at(-1) ?? 0;

/** Why a skill cannot be asked for in a profession, or null. */
export function badSkill(value: unknown, profession: SkillProfession): string | null {
  if (!isWhole(value, 0)) return "The required skill is not a whole number.";
  return Number(value) > mostOf(profession) ? `${profession.name} only reaches ${mostOf(profession)} skill.` : null;
}

export const gainsOf = (gains: any): Gains => Object.fromEntries(COLORS.map((color) => [color, {
  after: color === "orange" ? 0 : whole(gains?.[color]?.after), chance: Number(gains?.[color]?.chance), points: whole(gains?.[color]?.points),
}])) as Gains;

export function checkGains(gains: any, at: string, errors: Errors): void {
  let before = 0;
  for (const color of COLORS) {
    const gain = gains?.[color];
    const after = color === "orange" ? 0 : numberOf(gain?.after);
    if (!isWhole(after, 0)) errors[`${at}.${color}.after`] = "The skill is a whole number from 0.";
    else if (after < before) errors[`${at}.${color}.after`] = "Colors must begin in order.";
    else before = after;
    if (!(numberOf(gain?.chance) >= 0 && numberOf(gain?.chance) <= 100)) errors[`${at}.${color}.chance`] = "A chance is 0 to 100.";
    if (!isWhole(gain?.points, 0)) errors[`${at}.${color}.points`] = "Points are whole numbers from 0.";
  }
}

// ------------------------------------------------------------------- recipes

/** How a recipe can be learned: with no profession there is no skill and no trainer to learn it by. */
export function learnedByChoices(professionId: unknown): Array<{ value: string; label: string }> {
  const item = { value: "item", label: "A recipe item" };
  if (professionId === null || professionId === undefined || professionId === "") return [{ value: "known", label: "Everyone knows it" }, item];
  return [{ value: "skill", label: "On its own, at the required skill" }, { value: "trainer", label: "A trainer" }, item];
}

/** A recipe's draft moved to another profession, or to none: it takes that one's colors unless it has its own. */
export function withProfession(draft: any, profession: Profession | null, known: Known): any {
  const next = { ...draft, profession_id: profession?.id ?? null };
  if (!next.own_colors && profession) next.colors = copyOf(profession.gains);
  if (!learnedByChoices(next.profession_id).some((choice) => choice.value === next.learned_by)) next.learned_by = profession ? "trainer" : "known";
  if (!profession && !next.station) next.station = known.stationKinds[0]?.id ?? "";
  return next;
}

/** How an item sells and binds. */
export interface ItemOptions { name: string; sellable: boolean; binding: string }

/** A recipe's draft once the item it makes is picked, with that item's own options: saving writes them on the item. */
export function withResult(draft: any, options: ItemOptions[]): any {
  const own = options.find((item) => item.name === draft.result_item);
  return { ...draft, result_sellable: own?.sellable ?? true, result_binding: own?.binding ?? "none" };
}

/** What saving a recipe sends (PROFESSION_EDITOR_SAVE_RECIPE). A row with no item picked is left out. */
export function recipePacket(draft: any) {
  const hasProfession = idOf({ id: draft?.profession_id }) !== null;
  const learnedBy = text(draft?.learned_by);
  return {
    id: idOf(draft),
    name: text(draft?.name),
    station: text(draft?.station),
    materials: listOf(draft?.materials).filter((m) => text(m?.item)).map((m) => ({ item: text(m.item), quantity: whole(m.quantity) })),
    result_item: text(draft?.result_item),
    result_quantity: whole(draft?.result_quantity),
    profession_id: hasProfession ? Number(draft.profession_id) : null,
    required_skill: hasProfession ? whole(draft.required_skill) : 0,
    learned_by: learnedBy,
    train_cost: learnedBy === "trainer" ? whole(draft?.train_cost) : 0,
    // null is the profession's
    colors: hasProfession && draft?.own_colors ? gainsOf(draft.colors) : null,
    activity_id: idOf({ id: draft?.activity_id }),
    tools: listOf(draft?.tools).map(text).filter(Boolean),
    craft_ms: Math.round((numberOf(draft?.craft_seconds) || 0) * 1000),
    xp: whole(draft?.xp ?? 0),
    xp_gray: draft?.xp_gray !== false,
    result_sellable: draft?.result_sellable !== false,
    result_binding: text(draft?.result_binding) || "none",
    // none picked makes "Recipe: {name}"
    recipe_item: learnedBy === "item" && text(draft?.recipe_item) ? text(draft.recipe_item) : null,
  };
}

/** The server's checks, run here first, by field. The server runs them again and is the one that counts. */
export function validateRecipe(draft: any, known: Known): Errors {
  const errors: Errors = {};
  const { limits } = known;
  const profession = professionOf(known, draft?.profession_id);
  if (!text(draft?.name)) errors.name = "A recipe needs a name.";
  if (!text(draft?.station) && !profession) errors.station = "A recipe made anywhere needs a profession.";
  let materials = 0;
  listOf(draft?.materials).forEach((m, i) => {
    if (!text(m?.item)) return;
    materials++;
    if (!isWhole(m.quantity, 1, limits.quantityMax)) errors[`materials.${i}.quantity`] = `Each material is 1 to ${limits.quantityMax}.`;
  });
  if (materials < 1 || materials > limits.materialsMax) errors.materials = `A recipe needs 1 to ${limits.materialsMax} materials.`;
  if (!text(draft?.result_item)) errors.result_item = "Pick the item it makes.";
  if (!isWhole(draft?.result_quantity, 1, limits.quantityMax)) errors.result_quantity = `A recipe makes 1 to ${limits.quantityMax}.`;
  if (profession) {
    const wrong = badSkill(draft?.required_skill, profession);
    if (wrong) errors.required_skill = wrong;
    if (draft?.own_colors) checkGains(draft.colors, "colors", errors);
  }
  if (draft?.learned_by === "trainer" && !isWhole(draft?.train_cost, 0)) errors.train_cost = "That is not an amount of coin.";
  const seconds = numberOf(draft?.craft_seconds), most = limits.craftMsMax / 1000;
  if (!(seconds >= 0 && seconds <= most)) errors.craft_seconds = `A craft takes 0 to ${most} seconds.`;
  if (!isWhole(draft?.xp ?? 0, 0, limits.rule.xp)) errors.xp = `Experience is a whole number from 0 to ${limits.rule.xp}.`;
  return errors;
}

// --------------------------------------------------------------- professions

/** What saving a profession sends (PROFESSION_EDITOR_SAVE_PROFESSION). Its first rank never needs skill. */
export function professionPacket(draft: any) {
  return {
    id: idOf(draft),
    name: text(draft?.name),
    icon: text(draft?.icon) || null,
    description: text(draft?.description),
    kind: draft?.kind === "secondary" ? "secondary" : "primary",
    start_skill: whole(draft?.start_skill),
    ranks: listOf(draft?.ranks).map((rank, i): Rank => ({ name: text(rank?.name), raise: whole(rank?.raise), skill: i === 0 ? 0 : whole(rank?.skill), level: whole(rank?.level), cost: whole(rank?.cost) })),
    gains: gainsOf(draft?.gains),
  };
}

export function validateProfession(draft: any, known: Known): Errors {
  const errors: Errors = {};
  const ranks: Rank[] = listOf(draft?.ranks);
  if (!text(draft?.name)) errors.name = "A profession needs a name.";
  if (ranks.length === 0) errors.ranks = "A profession needs at least one rank.";
  else if (ranks.length > known.limits.ranksMax) errors.ranks = `A profession has at most ${known.limits.ranksMax} ranks.`;
  const reaches = reach(ranks);
  ranks.forEach((rank, i) => {
    const at = `ranks.${i}`;
    if (!text(rank.name)) errors[`${at}.name`] = "A rank needs a name.";
    if (!isWhole(rank.raise, 1)) errors[`${at}.raise`] = "It must raise the skill by 1 or more.";
    if (!isWhole(rank.level, 1)) errors[`${at}.level`] = "Character levels start at 1.";
    if (!isWhole(rank.cost, 0)) errors[`${at}.cost`] = "That is not an amount of coin.";
    if (i === 0) return;
    if (!isWhole(rank.skill, 0)) errors[`${at}.skill`] = "The skill is a whole number from 0.";
    else if (Number(rank.skill) > reaches[i - 1]!) errors[`${at}.skill`] = `The ranks before it only reach ${reaches[i - 1]}.`;
  });
  if (ranks.length > 0 && !isWhole(draft?.start_skill, 0, reaches[0])) errors.start_skill = `The skill it starts with is 0 to ${reaches[0]}, what its first rank reaches.`;
  checkGains(draft?.gains, "gains", errors);
  return errors;
}

// ------------------------------------------------------------------ stations

/** What saving a kind of station sends (PROFESSION_EDITOR_SAVE_STATION_KIND). */
export function stationKindPacket(draft: any) {
  return { id: text(draft?.id) || null, label: text(draft?.label), sprite: text(draft?.sprite) || null, size: whole(draft?.size) };
}

export function validateStationKind(draft: any, { limits }: Pick<Known, "limits">): Errors {
  const errors: Errors = {};
  if (!text(draft?.label)) errors.label = "A station needs a name.";
  if (!isWhole(draft?.size, limits.stationSizeMin, limits.stationSizeMax)) errors.size = `A station is ${limits.stationSizeMin} to ${limits.stationSizeMax} px.`;
  return errors;
}

/** A station put beside the admin, at their feet (`feet`: how far below their position their feet are). */
export function stationBesideAdmin(position: { x: number; y: number }, feet: number, station: string): StationSpot {
  return { x: Math.round(position.x) + BESIDE, y: Math.round(position.y + feet), station };
}

/** What saving the stations of a map sends (PROFESSION_EDITOR_SAVE_STATIONS). */
export function stationsPacket(map: string, stations: StationSpot[]) {
  return { map, stations: stations.map(({ x, y, station }) => ({ x, y, station })) };
}

export function validateStations(draft: { stations: StationSpot[] }, { limits }: Pick<Known, "limits">): Errors {
  const errors: Errors = {};
  const seen = new Set<string>();
  draft.stations.forEach((spot, i) => {
    for (const axis of ["x", "y"] as const) {
      if (!isWhole(spot[axis], 0, limits.coordinateMax)) errors[`stations.${i}.${axis}`] = `${axis.toUpperCase()} must be a whole number from 0 to ${limits.coordinateMax}.`;
    }
    const at = `${spot.x}:${spot.y}`;
    if (seen.has(at)) errors[`stations.${i}`] = "Another station stands on the same spot.";
    seen.add(at);
  });
  return errors;
}

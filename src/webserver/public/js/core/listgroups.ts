/** Long editor lists grouped by where things are, then by what they are, under headings that open and close. No page here, so it can be tested alone. */
import type { ListHead, ListRow } from "./tooleditor.js";
import { zoneAt, type ClientZone } from "./zonelogic.js";

/** A map, as the server describes it to the editors. */
export interface Place {
  map: string;
  /** Of a dungeon or a raid: its name. */
  name?: string;
  type?: "dungeon" | "raid";
  /** The size of a tile in px. */
  tile: [number, number];
  zones: ClientZone[];
}

/** The first heading something is listed under: where it is, for most lists. */
export interface Spot {
  id: string;
  name: string;
  /** What it is: the map a zone is on, "Dungeon" or "Raid". */
  note: string;
  /** Its place among the others: the lowest first. */
  order: number;
  /** What is in it is listed right under it, without a second heading. */
  flat?: boolean;
  /** It starts open. */
  open?: boolean;
}

/** What something is: the second heading. */
export interface Kind { id: string; name: string }
export interface KindGroup<T> { id: string; name: string; entries: T[] }
export interface ListGroup<T> {
  id: string;
  name: string;
  note: string;
  flat: boolean;
  open: boolean;
  /** How many entries are in it, each counted once. */
  count: number;
  kinds: KindGroup<T>[];
}

/** As the tools write a stored name (toolkit.ts, words; that file needs a page): "rare_elite" is "Rare elite". */
export function nameWords(value: string): string {
  const text = value.replace(/[_-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The spot a point (px) of a map is in: its smallest zone there, or the map itself. */
export function spotOf(map: string, x: number, y: number, place: Place | undefined): Spot {
  if (place?.type) return { id: `map:${map}`, name: place.name || nameWords(map), note: nameWords(place.type), order: place.type === "raid" ? 3 : 2 };
  const zone = place?.zones.length ? zoneAt(place.zones, x / (place.tile[0] || 16), y / (place.tile[1] || 16)) : null;
  if (zone) return { id: `zone:${map}:${zone.name}`, name: zone.name, note: nameWords(map), order: 0 };
  return { id: `map:${map}`, name: place?.zones.length ? `${nameWords(map)}, outside its zones` : nameWords(map) || "No map", note: "", order: 1 };
}

/** The spots each creature is found at, by its id. A spawn pool's rare creature is found where the pool's spawn points are. */
export function spotsOfCreatures(spawns: readonly any[], pools: readonly any[], places: readonly Place[]): Map<number, Spot[]> {
  const byMap = new Map(places.map((place) => [place.map, place]));
  const rares = new Map<number, number>(pools.filter((p) => p.rare_template_id).map((p) => [Number(p.id), Number(p.rare_template_id)]));
  const found = new Map<number, Spot[]>();
  const put = (creature: number, spot: Spot) => {
    const spots = found.get(creature);
    if (!spots) found.set(creature, [spot]);
    else if (!spots.some((s) => s.id === spot.id)) spots.push(spot);
  };
  for (const spawn of spawns) {
    const map = String(spawn.map ?? "").replace(/\.json$/i, "");
    const spot = spotOf(map, Number(spawn.x), Number(spawn.y), byMap.get(map));
    put(Number(spawn.template_id), spot);
    const rare = spawn.pool_id ? rares.get(Number(spawn.pool_id)) : undefined;
    if (rare) put(rare, spot);
  }
  return found;
}

/**
 * The entries by spot and, in each, by kind in the order of `kinds` (one not in it comes last, by its own name). An entry with
 * several spots or kinds is listed in each of them.
 */
export function groupEntries<T>(entries: readonly T[], spotsOf: (entry: T) => readonly Spot[], kindsOf: (entry: T) => readonly string[], kinds: readonly Kind[]): ListGroup<T>[] {
  const zones = new Map<string, { spot: Spot; entries: T[] }>();
  for (const entry of entries) {
    for (const spot of spotsOf(entry)) {
      let zone = zones.get(spot.id);
      if (!zone) zones.set(spot.id, zone = { spot, entries: [] });
      zone.entries.push(entry);
    }
  }
  const at = new Map(kinds.map((kind, index) => [kind.id, index]));
  return [...zones.values()]
    .sort((a, b) => a.spot.order - b.spot.order || a.spot.note.localeCompare(b.spot.note) || a.spot.name.localeCompare(b.spot.name))
    .map(({ spot, entries: here }) => {
      const byKind = new Map<string, T[]>();
      for (const entry of here) for (const kind of kindsOf(entry)) {
        const same = byKind.get(kind);
        if (same) same.push(entry);
        else byKind.set(kind, [entry]);
      }
      return {
        id: spot.id, name: spot.name, note: spot.note, flat: !!spot.flat, open: !!spot.open, count: here.length,
        kinds: [...byKind].sort(([a], [b]) => (at.get(a) ?? kinds.length) - (at.get(b) ?? kinds.length))
          .map(([kind, list]) => ({ id: `${spot.id}|${kind}`, name: kinds[at.get(kind) ?? -1]?.name ?? nameWords(kind), entries: list })),
      };
    });
}

/** Which headings of a grouped list are open, and its rows. All is closed until it is opened; a search opens what it found. */
export class FoldedList<T> {
  /** The headings turned from how they start, and those closed again among what a search found. */
  private turned = new Set<string>();
  private closedFound = new Set<string>();
  private query = "";

  constructor(private redraw: () => void) {}

  rows(groups: readonly ListGroup<T>[], opts: { query: string; holds: (entry: T) => boolean; rowOf: (entry: T) => ListRow }): Array<ListRow | ListHead> {
    if (opts.query !== this.query) this.closedFound.clear();
    this.query = opts.query;
    const rows: Array<ListRow | ListHead> = [];
    const put = (list: readonly T[], under: string, depth: 1 | 2) => {
      for (const entry of list) {
        const row = opts.rowOf(entry);
        rows.push({ ...row, key: `${under}|${row.id}`, depth });
      }
    };
    for (const zone of groups) {
      const starts = this.starts(zone, groups), open = this.isOpen(zone.id, starts);
      rows.push({ head: zone.id, name: zone.name, note: zone.note, count: zone.count, open, holds: zone.kinds.some((k) => k.entries.some(opts.holds)), onToggle: () => this.toggle(zone.id) });
      if (!open) continue;
      for (const kind of zone.kinds) {
        if (zone.flat) {
          put(kind.entries, zone.id, 1);
          continue;
        }
        const shows = this.isOpen(kind.id, false);
        rows.push({ head: kind.id, name: kind.name, count: kind.entries.length, open: shows, depth: 1, holds: kind.entries.some(opts.holds), onToggle: () => this.toggle(kind.id) });
        if (shows) put(kind.entries, kind.id, 2);
      }
    }
    return rows;
  }

  /** Opens the headings over an entry, unless one of its rows shows already. */
  show(groups: readonly ListGroup<T>[], holds: (entry: T) => boolean): void {
    if (this.query) return;
    const over = groups.flatMap((zone) => zone.kinds.filter((kind) => kind.entries.some(holds)).map((kind) => ({ zone, kind })));
    const zoneOpen = (zone: ListGroup<T>) => this.isOpen(zone.id, this.starts(zone, groups));
    const kindOpen = (zone: ListGroup<T>, kind: KindGroup<T>) => zone.flat || this.isOpen(kind.id, false);
    if (!over.length || over.some(({ zone, kind }) => zoneOpen(zone) && kindOpen(zone, kind))) return;
    const { zone, kind } = over.find((o) => zoneOpen(o.zone)) ?? over[0]!;
    if (!zoneOpen(zone)) this.turn(this.turned, zone.id);
    if (!kindOpen(zone, kind)) this.turn(this.turned, kind.id);
  }

  /** The only heading of a list starts open: there is nothing to choose between. */
  private starts(zone: ListGroup<T>, groups: readonly ListGroup<T>[]): boolean {
    return zone.open || groups.length === 1;
  }

  private isOpen(id: string, starts: boolean): boolean {
    return this.query ? !this.closedFound.has(id) : this.turned.has(id) !== starts;
  }

  private toggle(id: string): void {
    this.turn(this.query ? this.closedFound : this.turned, id);
    this.redraw();
  }

  private turn(set: Set<string>, id: string): void {
    if (!set.delete(id)) set.add(id);
  }
}

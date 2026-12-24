// How a list of items is grouped, and where an item's icon is: shared by the item editor and the item preview. No page here,
// so it can be tested alone.
import { groupEntries, nameWords, type ListGroup, type Spot } from "./listgroups.js";

/** What the server sends with the items (ITEM_EDITOR_DATA): only what is read here. */
export interface ItemListData {
  types?: string[];
  qualities?: string[];
  slots?: string[];
  icons?: Array<{ name: string; image: string | null }>;
  assetServerUrl?: string;
}

/** The second heading an item is under: its slot for equipment, its quality for the rest. */
export function shelfOf(item: any): string {
  return item.type === "equipment" ? String(item.equipment_slot || "no_slot") : String(item.quality || "common");
}

/** The items by type, then equipment by its slot and the rest by quality; in each, the lowest level first. */
export function groupItems(items: readonly any[], data: ItemListData): ListGroup<any>[] {
  const types = data.types ?? [], slots = data.slots ?? [], qualities = data.qualities ?? [];
  const level = (item: any) => Number(item.level_requirement) || 0;
  const spot = (item: any): Spot => {
    const type = String(item.type || "miscellaneous");
    return { id: type, name: nameWords(type), note: "", order: types.includes(type) ? types.indexOf(type) : types.length };
  };
  return groupEntries([...items].sort((a, b) => level(a) - level(b)), (item) => [spot(item)], (item) => [shelfOf(item)],
    [...slots, "no_slot", ...qualities].map((id) => ({ id, name: nameWords(id) })));
}

/** The picture of an icon by its name: the listed one, or one asked of the asset server the way the game does. */
export function itemIcon(name: unknown, data: ItemListData): string | null {
  const wanted = String(name ?? "").trim();
  if (!wanted) return null;
  const bare = wanted.replace(/\.(png|jpg|jpeg|gif)$/i, "");
  const listed = (data.icons ?? []).find((i) => String(i.name).toLowerCase() === bare.toLowerCase());
  if (listed?.image) return listed.image;
  return data.assetServerUrl ? `${data.assetServerUrl}/icon?name=${encodeURIComponent(bare)}` : null;
}

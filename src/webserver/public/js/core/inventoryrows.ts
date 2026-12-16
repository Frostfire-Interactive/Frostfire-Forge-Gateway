// Worn equipment does not stack: each copy is its own row of the bags, with its own id, and one copy can be bound to
// its owner while another is not. These name the copy a slot holds, build what is sent about it, and say how an item
// binds. No imports, so the tests load it alone.

/** Asked before a copy that binds when equipped is put on for the first time. */
export const BIND_CONFIRM = "Equipping this will bind it to you.";

const lower = (value: unknown) => String(value ?? "").toLowerCase();

/** The row a slot holds: the copy with its id when there is one, else the first of that name. */
export function rowOf(inventory: any[], id: unknown, name: unknown): any | null {
  const rows = Array.isArray(inventory) ? inventory : [];
  if (id !== undefined && id !== null && id !== "") {
    const byId = rows.find((row) => row && Number(row.id) === Number(id));
    if (byId) return byId;
  }
  return rows.find((row) => row && lower(row.name) === lower(name)) ?? null;
}

/** The slots of the bags as saved: each one that holds something, with the copy's id when it is known. */
export function slotEntries(slots: Array<{ name?: string; id?: string; bagSlot?: string }>, inventory: any[]): Array<{ item: string; slot: number; bag_slot: number; id?: number }> {
  const entries: Array<{ item: string; slot: number; bag_slot: number; id?: number }> = [];
  slots.forEach((held, slot) => {
    if (!held?.name) return;
    const row = rowOf(inventory, held.id, held.name);
    const bagSlot = Number(row?.bag_slot ?? held.bagSlot ?? 0) || 0;
    const entry: { item: string; slot: number; bag_slot: number; id?: number } = { item: held.name, slot, bag_slot: bagSlot };
    if (row?.id != null && Number.isFinite(Number(row.id))) entry.id = Number(row.id);
    entries.push(entry);
  });
  return entries;
}

/** What equipping a copy sends: its name, the slot it came from, and its id when it is known. */
export function equipData(row: any, name: string, slotIndex: number | undefined): { item: string; slotIndex: number | undefined; id?: number } {
  const data: { item: string; slotIndex: number | undefined; id?: number } = { item: name, slotIndex };
  if (row?.id != null && Number.isFinite(Number(row.id))) data.id = Number(row.id);
  return data;
}

/** How an item binds. One made before binding was a choice, marked soulbound, is soulbound. */
export const bindingOf = (item: any): string => {
  if (item?.soulbound === true || Number(item?.soulbound) === 1 || item?.binding === "soulbound") return "soulbound";
  return item?.binding === "equip" ? "equip" : "none";
};
const isBound = (item: any) => item?.bound === true || Number(item?.bound) === 1;

/** Whether putting on this copy binds it: the player is asked first. */
export function needsBindConfirm(row: any): boolean {
  return bindingOf(row) === "equip" && !isBound(row);
}

/** The line a tooltip shows of how an item binds, or null when it does not. A copy already bound is soulbound. */
export function bindingLine(item: any): string | null {
  const binding = bindingOf(item);
  if (binding === "soulbound" || (binding === "equip" && isBound(item))) return "Soulbound";
  if (binding === "equip") return "Binds when equipped";
  return null;
}

/** Whether an item is a recipe item: a consumable that teaches a crafting recipe when used. */
export function teachesRecipe(item: any): boolean {
  if (!item || item.type !== "consumable") return false;
  const id = Number(item.teaches_recipe);
  return item.teaches_recipe !== null && item.teaches_recipe !== undefined && Number.isInteger(id) && id > 0;
}

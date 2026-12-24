import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BIND_CONFIRM, bindingLine, bindingOf, equipData, needsBindConfirm, rowOf, slotEntries, teachesRecipe } from "../webserver/public/js/core/inventoryrows.ts";
import { sellPriceOf } from "../webserver/public/js/core/coins.ts";

// Worn equipment no longer stacks: each copy is its own row with its own id, and a copy can be bound to its owner while
// another is not. The client names the copy it means by its id, and says how each item binds.

const core = (file: string) => readFileSync(join(import.meta.dir, "../webserver/public/js/core", file), "utf8").replace(/\r\n/g, "\n");
const sword = (id: number, over: Record<string, any> = {}) => ({ id, name: "Iron Sword", type: "equipment", equipment_slot: "weapon", quantity: 1, bound: 0, binding: "none", ...over });
const bags = [sword(4), sword(9, { bound: 1, binding: "equip" }), { id: 12, name: "Iron Ore", type: "material", quantity: 20 }];

describe("the copy a slot means", () => {
  test("by its id, among copies of one item", () => {
    expect(rowOf(bags, "9", "Iron Sword")?.id).toBe(9);
    expect(rowOf(bags, 4, "Iron Sword")?.id).toBe(4);
  });

  test("by name when no id is known, or the id is gone", () => {
    expect(rowOf(bags, undefined, "Iron Ore")?.id).toBe(12);
    expect(rowOf(bags, 77, "Iron Sword")?.id).toBe(4);
    expect(rowOf(bags, undefined, "Moon Dust")).toBeNull();
  });
});

describe("what is sent", () => {
  test("slots to save name each copy's id", () => {
    const slots = [{ name: "Iron Sword", id: "9" }, {}, { name: "Iron Ore", id: "12", bagSlot: "2" }];
    expect(slotEntries(slots, bags)).toEqual([
      { item: "Iron Sword", slot: 0, bag_slot: 0, id: 9 },
      { item: "Iron Ore", slot: 2, bag_slot: 2, id: 12 },
    ]);
  });

  test("equipping names the copy", () => {
    expect(equipData(bags[1], "Iron Sword", 3)).toEqual({ item: "Iron Sword", slotIndex: 3, id: 9 });
    expect(equipData(null, "Iron Sword", undefined)).toEqual({ item: "Iron Sword", slotIndex: undefined });
  });
});

describe("binding", () => {
  test("an unbound copy that binds when equipped asks first", () => {
    expect(needsBindConfirm(sword(1, { binding: "equip" }))).toBe(true);
    expect(needsBindConfirm(sword(1, { binding: "equip", bound: 1 }))).toBe(false);
    expect(needsBindConfirm(sword(1, { binding: "soulbound" }))).toBe(false);
    expect(needsBindConfirm(sword(1))).toBe(false);
    expect(BIND_CONFIRM).toBe("Equipping this will bind it to you.");
  });

  test("the tooltip line for each", () => {
    expect(bindingLine(sword(1, { binding: "soulbound" }))).toBe("Soulbound");
    expect(bindingLine({ name: "Old Blade", soulbound: 1 })).toBe("Soulbound");
    expect(bindingLine(sword(1, { binding: "equip" }))).toBe("Binds when equipped");
    expect(bindingLine(sword(1, { binding: "equip", bound: 1 }))).toBe("Soulbound");
    expect(bindingLine(sword(1))).toBeNull();
  });
});

describe("an item vendors do not buy", () => {
  test("shows no sell price", () => {
    expect(sellPriceOf({ name: "Banner", type: "miscellaneous", sell_price: 50, sellable: false })).toBe(0);
    expect(sellPriceOf({ name: "Banner", type: "miscellaneous", sell_price: 50, sellable: 0 })).toBe(0);
    expect(sellPriceOf({ name: "Banner", type: "miscellaneous", sell_price: 50, sellable: 1 })).toBe(50);
  });
});

describe("the client sends ids and shows binding", () => {
  test("the bags keep each copy's id and send it when saving slots, equipping and deleting", () => {
    const socket = core("socket.ts");
    expect(socket).toContain("if (item.id != null) slot.dataset.itemId = String(item.id);");
    expect(socket).toContain("data: equipData(rowOf(cache.inventory || [], dragEvent.dataTransfer.getData(\"inventory-item-id\"), itemName), itemName, slotIndex ? parseInt(slotIndex) : undefined),");
    const ui = core("ui.ts");
    expect(ui).toContain("slotEntries(");
    expect(ui).toContain("event.dataTransfer.setData(\"inventory-item-id\", slot.dataset.itemId);");
    expect(ui.match(/await equipWithConfirm\(/g)?.length).toBe(2);
    expect(ui).toContain("if (sourceSlot.dataset.itemId) slot.dataset.itemId = sourceSlot.dataset.itemId;");
    expect(core("events.ts")).toContain("data: { item: itemName, from, slot, id: itemId }");
  });

  test("the tooltip says how an item binds", () => {
    expect(core("tooltip.ts")).toContain("const binds = bindingLine(itemData);");
  });

  test("the item editor sets binding and whether vendors buy it", () => {
    const editor = core("itemeditorbridge.ts");
    expect(editor).toContain('{ key: "binding", label: "Binding", type: "select"');
    expect(editor).toContain('{ key: "sellable", label: "Vendors buy it", type: "switch"');
    expect(editor).not.toContain('{ key: "soulbound", label: "Soulbound", type: "switch"');
  });
});

describe("an item opened in the item editor", () => {
  // Saving it as "Does not bind" because only its old column says so would unbind it.
  test("binds as it does in play when only the old soulbound column is set", () => {
    expect(bindingOf({ name: "Old Rod", soulbound: 1, binding: "none" })).toBe("soulbound");
    expect(bindingOf({ name: "Ring", soulbound: 0, binding: "equip" })).toBe("equip");
    expect(bindingOf({ name: "Ore", soulbound: 0 })).toBe("none");
    expect(core("itemeditorbridge.ts")).toContain("draft.binding = bindingOf(draft);");
  });
});

describe("a recipe item", () => {
  test("is a consumable that names the recipe it teaches", () => {
    expect(teachesRecipe({ name: "Recipe: Steel", type: "consumable", teaches_recipe: 3 })).toBe(true);
    expect(teachesRecipe({ name: "Recipe: Steel", type: "consumable", teaches_recipe: null })).toBe(false);
    expect(teachesRecipe({ name: "Odd", type: "material", teaches_recipe: 3 })).toBe(false);
  });

  test("can be used, and says what using it does", () => {
    const consumables = core("consumables.ts");
    expect(consumables).toContain("return teleportsHome(item) || teachesRecipe(item) || restores(item) || effectText(item) !== null;");
    expect(consumables).toContain('if (teachesRecipe(item)) return "Use: Teaches a crafting recipe.";');
  });
});

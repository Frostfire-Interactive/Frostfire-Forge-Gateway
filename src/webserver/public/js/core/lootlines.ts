/** The rows of the loot list (lootlist.ts), without the page they are drawn on. */

export interface LootLine { name: string; quantity: number; quality: string; icon: string | null; /** Money; 0 on an item's row. */ copper: number }

/** What the server said the player got, as a row; null for nothing. */
export function held(data: any): LootLine | null {
  const copper = Math.trunc(Number(data?.copper) || 0);
  if (copper > 0) return { name: "", quantity: 1, quality: "common", icon: null, copper };
  const name = String(data?.itemName ?? "");
  if (!name) return null;
  return { name, quantity: Math.max(1, Math.trunc(Number(data.quantity) || 1)), quality: String(data.quality ?? "common"), icon: typeof data.icon === "string" && data.icon ? data.icon : null, copper: 0 };
}

/** Adds a row to those waiting, or to the row shown or waiting that has the same item or is money too. Returns the row it is in. */
export function put(line: LootLine, shown: LootLine[], waiting: LootLine[]): LootLine {
  const same = [...shown, ...waiting].find((other) => (line.copper > 0 ? other.copper > 0 : other.copper === 0 && other.name === line.name && other.quality === line.quality));
  if (!same) {
    waiting.push(line);
    return line;
  }
  if (line.copper > 0) same.copper += line.copper;
  else same.quantity += line.quantity;
  return same;
}

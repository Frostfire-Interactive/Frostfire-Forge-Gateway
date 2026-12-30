import query from "../controllers/sqldatabase";

let renamed = false;

/** What the stats table names mana: "stamina" until a game server that knows it as mana has started on this database. */
export async function manaColumn(): Promise<"mana" | "stamina"> {
  if (renamed) return "mana";
  try {
    await query("SELECT mana FROM stats LIMIT 1");
    renamed = true;
    return "mana";
  } catch {
    return "stamina";
  }
}

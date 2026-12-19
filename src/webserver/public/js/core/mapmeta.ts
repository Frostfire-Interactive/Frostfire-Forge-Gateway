// Keeps each map's static LOAD_MAP part (all but the spawn) by the hash the server gave it, so that a later login on the
// same map is sent the spawn only (the engine's socket/mapmeta.ts). Kept in localStorage; what this page read at login
// or was sent since is held in memory too, so a map named in the AUTH packet is always at hand when its LOAD_MAP comes.

const PREFIX = "ffmapmeta:";
const INDEX = "ffmapmeta:index";
// Maps kept: a world's part is about 260 KB, and localStorage holds about 5 MB for the whole site.
const MAX_KEPT = 12;

type Entry = { name: string; hash: string; at: number };
const held = new Map<string, { hash: string; json: string }>();

function readIndex(): Entry[] {
  try {
    const list = JSON.parse(localStorage.getItem(INDEX) || "[]");
    return Array.isArray(list) ? list.filter((e) => e && typeof e.name === "string" && typeof e.hash === "string") : [];
  } catch {
    return [];
  }
}

function writeIndex(list: Entry[]): void {
  try {
    localStorage.setItem(INDEX, JSON.stringify(list));
  } catch {
    // Full: the entries stay as they are.
  }
}

/** The maps kept, map name -> hash, for the AUTH packet. Reads them into memory so their LOAD_MAP can use them. */
export function heldMapHashes(): Record<string, string> {
  const out: Record<string, string> = {};
  const kept: Entry[] = [];
  for (const entry of readIndex().sort((a, b) => b.at - a.at).slice(0, MAX_KEPT)) {
    const json = held.get(entry.name)?.hash === entry.hash ? held.get(entry.name)!.json : localStorage.getItem(PREFIX + entry.name);
    if (!json) continue;
    held.set(entry.name, { hash: entry.hash, json });
    out[entry.name] = entry.hash;
    kept.push(entry);
  }
  writeIndex(kept);
  return out;
}

function keep(name: string, hash: string, json: string): void {
  let list = readIndex().filter((e) => e.name !== name);
  for (;;) {
    try {
      localStorage.setItem(PREFIX + name, json);
      break;
    } catch {
      // Full: the oldest map goes, then try again.
      list.sort((a, b) => a.at - b.at);
      const oldest = list.shift();
      if (!oldest) return;
      localStorage.removeItem(PREFIX + oldest.name);
    }
  }
  list.push({ name, hash, at: Date.now() });
  list.sort((a, b) => b.at - a.at);
  for (const gone of list.slice(MAX_KEPT)) localStorage.removeItem(PREFIX + gone.name);
  writeIndex(list.slice(0, MAX_KEPT));
}

/**
 * A LOAD_MAP's data made whole: one sent as its spawn only (`cached`) gets the kept static part, and one sent in full is
 * kept for next time.
 */
export function wholeLoadMap(data: any): any {
  if (!data || typeof data !== "object" || typeof data.metaHash !== "string") return data;
  const name = String(data.name ?? "");
  if (data.cached) {
    const kept = held.get(name);
    if (!kept || kept.hash !== data.metaHash) {
      console.warn(`LOAD_MAP of ${name} named a kept map part this page does not hold`);
      return data;
    }
    const { cached: _cached, ...spawn } = data;
    return { ...JSON.parse(kept.json), ...spawn };
  }
  const { spawnX: _x, spawnY: _y, direction: _d, metaHash, ...rest } = data;
  const json = JSON.stringify(rest);
  held.set(name, { hash: metaHash, json });
  keep(name, metaHash, json);
  return data;
}

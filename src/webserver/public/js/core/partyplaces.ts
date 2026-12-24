// Where the party is, for the world map: asked of the server while the map is open (PARTY_PLACES), and moved smoothly from
// one answer to the next.

interface Spot { x: number; y: number; toX: number; toY: number }
const members = new Map<string, Map<string, Spot>>();
/** No answer after this long: asked again (ms). */
const ASK_AGAIN_MS = 5000;
/** A member further than this from where they were shown is put there at once (map px). */
const JUMP = 1600;
const bare = (name: unknown) => String(name ?? "").replace(/\.json$/i, "");
let nextAsk = 0;

/** The map was opened: the party is asked for at once, and none are shown until the answer is there. */
export function startPartyPlaces(): void {
  members.clear();
  nextAsk = 0;
}

/** Whether it is time to ask the server; the answer says when to ask next. */
export function partyPlacesDue(now: number): boolean {
  if (now < nextAsk) return false;
  nextAsk = now + ASK_AGAIN_MS;
  return true;
}

/** The server's answer: every member it could find, each with a spot on every map they are shown on. */
export function setPartyPlaces(data: any, now: number): void {
  const every = Number(data?.every);
  nextAsk = every > 0 ? now + every : Infinity;
  const there = new Set<string>();
  for (const member of Array.isArray(data?.members) ? data.members : []) {
    const name = String(member?.name ?? "");
    if (!name) continue;
    there.add(name);
    const before = members.get(name), spots = new Map<string, Spot>();
    for (const spot of Array.isArray(member.spots) ? member.spots : []) {
      const x = Number(spot?.x), y = Number(spot?.y), map = bare(spot?.map);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const was = before?.get(map);
      spots.set(map, was && Math.hypot(was.x - x, was.y - y) <= JUMP ? { ...was, toX: x, toY: y } : { x, y, toX: x, toY: y });
    }
    members.set(name, spots);
  }
  for (const name of members.keys()) if (!there.has(name)) members.delete(name);
}

/** The party members on a map, by name, moved on by `dt` seconds. */
export function partyPlacesOn(map: string, dt: number): Array<{ name: string; x: number; y: number }> {
  const k = 1 - Math.exp(-dt * 4), here = bare(map), list: Array<{ name: string; x: number; y: number }> = [];
  for (const [name, spots] of members) {
    const spot = spots.get(here);
    if (!spot) continue;
    spot.x += (spot.toX - spot.x) * k;
    spot.y += (spot.toY - spot.y) * k;
    list.push({ name, x: spot.x, y: spot.y });
  }
  return list;
}

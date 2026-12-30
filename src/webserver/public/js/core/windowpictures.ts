import { groundSpot } from "./battleparts.js";
import { loadHead, loadPlace, type MapSize, type Spot } from "./battlepictures.js";
import type { BossMark } from "./worldmapdata.js";

/** Loads the pictures of the battlegrounds and the group finder in the background, so their windows open with them. */

type Head = BossMark["sprite"];
interface WindowPictures {
  grounds: Array<{ map: MapSize | null; objectives: Array<Spot & { head: Head }> }>;
  dungeons: Array<Spot & { map: MapSize }>;
}
/** How many are loaded at a time: the world comes first. */
const AT_ONCE = 4;

const waiting: Array<() => Promise<void>> = [];
let running = 0;
function next(): void {
  while (running < AT_ONCE && waiting.length) {
    running++;
    void waiting.shift()!().finally(() => { running--; next(); });
  }
}
function load(all: Array<() => Promise<void>>): void {
  waiting.push(...all);
  next();
}

/** WINDOW_PICTURES: what the windows have pictures of. */
export function onWindowPictures(data: WindowPictures): void {
  load([
    ...data.grounds.flatMap((one) => [
      () => loadPlace(one.map, groundSpot(one)),
      ...one.objectives.map((each) => () => (each.head ? loadHead(each.head) : loadPlace(one.map, each))),
    ]),
    ...data.dungeons.map((one) => () => loadPlace(one.map, one)),
  ]);
}

const asked = new Set<string>();
/** The heads of the bosses the group finder tells of: each is there when its dungeon is picked. */
export function loadHeads(heads: Head[]): void {
  load(heads.filter((head) => {
    const key = JSON.stringify(head);
    return !!head && !asked.has(key) && !!asked.add(key);
  }).map((head) => () => loadHead(head)));
}

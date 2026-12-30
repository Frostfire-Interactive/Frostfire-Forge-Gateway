import type { WorldContext } from "./glworld/context.js";
import { HAND_OVER, headUpOf } from "./carry.js";
import { castBarHeight, cutTo } from "./castbar.js";
import { levelColor } from "./levelcolor.js";
import { drawPlateText, onPixel } from "./nameplatecache.js";
import { inScreenPixels, plateFont, plateNameSize, plateTextSize, plateWidth } from "./namesize.js";
import { BAR_HIGH, drawPlateBar, healthColor, TRACK, UNDER_BAR } from "./platebars.js";
import { raisedBy } from "./playersize.js";
import { signBetween } from "./ownpicture.js";

// The plate over the head of everyone in the world. A player and a creature have the name on the left and the level on the right, the
// bar of health under them and the health in figures under that; the bar of a cast has its place below, always kept free, so
// nothing moves when a cast begins. One's own plate has none and is that much lower: one's own cast bar is over the hotbar. An NPC has its name alone, in the middle. All of it is in pixels of the screen, the same at every zoom. What group someone
// belongs to, a guild or a title, stands under the feet in the same letters (npcplate.ts).

/** From the lowest part of the plate down to the head, and between its rows. */
const OVER_HEAD = 2, UNDER_NAME = 8, UNDER_FIGURES = 8, LETTERS_BELOW = 4;

export interface PlatePlayer {
  isDead?: boolean; isGhost?: boolean;
  stats?: { health?: number; total_max_health?: number; max_health?: number; absorbtion?: number; level?: number } | null;
  layeredAnimation?: any;
}

export const maxHealthOf = (player: PlatePlayer): number => Number(player.stats?.total_max_health || player.stats?.max_health) || 0;

/** What a plate has besides the name: the health, and the place for a cast bar under it. */
export interface PlateParts { bar: boolean; cast: boolean }
/** One dead or a ghost has the name alone. */
export function partsOfPlayer(player: PlatePlayer, isOwn: boolean): PlateParts {
  const bar = !player.isDead && !player.isGhost && maxHealthOf(player) > 0;
  return { bar, cast: bar && !isOwn };
}

/** 517 -> "517", 4230 -> "4.2K", 186800 -> "187K", 2400000 -> "2.4M". */
export function shortHealth(health: number): string {
  const whole = Math.max(0, Math.round(health));
  if (whole < 1000) return `${whole}`;
  const [by, letter] = whole >= 999_500 ? [1e6, "M"] : [1e3, "K"], many = whole / by;
  return `${many >= 99.95 ? Math.round(many) : many.toFixed(1)}${letter}`;
}

/** "3.2K (74%)": never 0% of someone alive, nor 100% of someone hurt. */
export function healthFigures(health: number, most: number): string {
  const share = Math.round((health / most) * 100);
  return `${shortHealth(health)} (${health <= 0 ? 0 : health >= most ? 100 : Math.max(1, Math.min(99, share))}%)`;
}

/** How much of the bar is health and how much a shield: a shield follows the health, which makes room for one that goes past the end. */
export function barShares(health: number, most: number, shield: number): { health: number; shield: number } {
  const has = Math.max(0, Math.min(health, most)), guard = Math.max(0, shield), all = Math.max(most, has + guard, 1);
  return { health: has / all, shield: guard / all };
}

/** From someone's spot up to the top of the head in their layers, in the world, or 0 while it is not there yet. */
export function headIn(layers: any): number {
  let up = 0;
  for (const layer of [layers?.head, layers?.armor_helmet]) {
    const image = layer?.frames?.[layer.currentFrame]?.imageElement;
    if (image?.complete && image.naturalWidth) up = Math.max(up, headUpOf(layer) - HAND_OVER);
  }
  return up;
}

const heads = new WeakMap<object, number>();
/** From a player's spot up to the top of the head, in the world: over a mount as well. It stays as it is while they breathe and walk. */
export function headOver(player: PlatePlayer): number {
  const up = headIn(player.layeredAnimation?.layers), held = heads.get(player);
  if (up && (held === undefined || Math.abs(held - up) >= 5)) heads.set(player, up);
  return (heads.get(player) ?? 22) + raisedBy(player);
}

const tops = new WeakMap<object, { up: number; since: number; scale: number }>();
/** ms: how long the top of a body that is all one picture is looked for, as its layers come in one by one. */
const LOOKS = 1200;
/** The same for a body without a head of its own. Its art reaches up and down as it moves, so the top it had as it came is kept. */
export function topOver(host: object, up: number | null, scale: number, now = performance.now()): number {
  let kept = tops.get(host);
  if (!kept || kept.scale !== scale) {
    if (up === null) return 22 * scale;
    tops.set(host, kept = { up, since: now, scale });
  }
  if (up !== null && up > kept.up && now - kept.since < LOOKS) kept.up = up;
  return kept.up;
}

/** The rows of the plate, in pixels of the screen from the top of its name. */
export function plateRows(parts: PlateParts) {
  const name = Math.round(plateNameSize() * 0.78);
  if (!parts.bar) return { name, bar: 0, figures: 0, cast: 0, height: name + LETTERS_BELOW + OVER_HEAD };
  const bar = name + UNDER_NAME, figures = bar + BAR_HIGH + UNDER_BAR + Math.round(plateTextSize() * 0.78), cast = figures + UNDER_FIGURES;
  return { name, bar, figures, cast, height: (parts.cast ? cast + castBarHeight() : figures + LETTERS_BELOW) + OVER_HEAD };
}

/** From someone's spot up to the top of the plate, in the world, which is drawn at `zoom`: `head` is from there to the top of the head. */
export const plateOver = (head: number, parts: PlateParts, zoom: number): number => (Math.round(head * zoom) + plateRows(parts).height) / zoom;

/** Where the top left of the picture of a typing player's cloud (48 px a side) goes, from their spot up and to the side, in the world: up
 *  and to the right of the head, its tail beside it. The plate does not move it: it lies over the cloud. */
export const typingSpot = (player: PlatePlayer): { x: number; up: number } => ({ x: -5, up: headOver(player) + 36 });

export interface PlateSays extends PlateParts {
  name: string; color: string;
  /** How clear it is, 0 to 1. */
  clear: number;
  /** `ownLevel` is the level of the one who looks, which the color of the level is measured against. On their own plate it is left out: white. */
  level?: number; ownLevel?: number;
  health?: number; most?: number; shield?: number;
}

/** Draws it over someone whose spot is at (x, y) and whose head is `head` over that. */
export function drawOverheadPlate(context: CanvasRenderingContext2D, x: number, y: number, head: number, zoom: number, says: PlateSays): void {
  const rows = plateRows(says);
  context.shadowColor = "transparent";
  inScreenPixels(context, x, y - plateOver(head, says, zoom), zoom, () => {
    context.globalAlpha = says.clear;
    const t = context.getTransform(), top = onPixel(0, t.d, t.c, t.f), nameFont = plateFont(plateNameSize());
    if (!says.bar) return void drawPlateText(context, says.name, 0, top + rows.name, nameFont, says.color, "center", t);

    const wide = plateWidth(), left = onPixel(-wide / 2, t.a, t.b, t.e), right = left + wide, level = Number(says.level) || 0;
    const levelWide = level ? drawPlateText(context, `${level}`, right, top + rows.name, nameFont, says.ownLevel === undefined ? "#ffffff" : levelColor(level, says.ownLevel), "right", t) * 2 + 5 : 0;
    drawPlateText(context, cutTo(context, says.name, wide - levelWide, nameFont), left, top + rows.name, nameFont, says.color, "left", t);

    const health = Math.max(0, says.health ?? 0), most = Math.max(1, says.most ?? 1), bar = top + rows.bar, share = barShares(health, most, says.shield ?? 0);
    context.fillStyle = TRACK;
    context.fillRect(left - 1, bar - 1, wide + 2, BAR_HIGH + 2);
    const filled = Math.max(health > 0 ? 1 : 0, Math.round(share.health * wide)), guarded = Math.min(wide - filled, Math.round(share.shield * wide));
    drawPlateBar(context, healthColor(health / most), left, bar, filled, BAR_HIGH);
    drawPlateBar(context, "shield", left + filled, bar, guarded, BAR_HIGH);

    drawPlateText(context, healthFigures(health, most), left, top + rows.figures, plateFont(plateTextSize()), "#ffffff", "left", t);
  });
}

type Waiting = { y: number; own: boolean; target?: boolean; draw: (context: CanvasRenderingContext2D) => void };
const waiting = new Map<object, Waiting>();
/** Keeps the plate of someone who is being drawn, until everything in the world is and the light is over it (renderer.ts): it shows at
 *  night and is behind nothing. One not drawn in a frame has none in it. That of the player's `target` is over all others. */
export function platesLater(host: object, y: number, draw: Waiting["draw"], own = false, target = false): void {
  waiting.set(host, { y, own, target, draw });
}
const taken = (from: Map<object, Waiting>): Waiting[] => {
  const all = [...from.values()].sort((a, b) => Number(!!a.target) - Number(!!b.target) || a.y - b.y);
  from.clear();
  return all;
};
/** Those kept in this frame, the one who stands furthest in front last, and the target's after them. */
export const takePlates = (): Waiting[] => taken(waiting);

const signs = new Map<object, Waiting>();
/** Draws the letters under the feet, or the mark of a quest, with the character: whoever stands in front, and what covers the character,
 *  is over them, and the light leaves them as they are. Those of a ghost, who is on a layer of its own, wait until the light is over it
 *  (undercovers.ts drawSignsOn). `clear` is how clear they are, 0 to 1. */
export function drawSign(context: CanvasRenderingContext2D, host: object, y: number, clear: number, draw: Waiting["draw"], own = false): void {
  const sign = (on: CanvasRenderingContext2D) => {
    on.save();
    on.globalAlpha = clear;
    draw(on);
    on.restore();
  };
  const world = context as Partial<Pick<WorldContext, "unlit">>;
  if (!world.unlit) { if (!signBetween((scene) => drawSign(scene, host, y, clear, draw, own))) sign(context); }
  else if (!world.unlit(() => sign(context))) signs.set(host, { y, own, draw: sign });
}
export const signsWait = (): boolean => signs.size > 0;
export const takeSigns = (): Waiting[] => taken(signs);

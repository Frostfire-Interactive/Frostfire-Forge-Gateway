// What the item preview shows, worked out from the game's data: the animations of the character's sheet, the slots that are
// drawn when worn, the art that is missing, and the steps between frames. No page here, so it can be tested alone.
import { LAYER_SPRITE_KEYS } from "./layersheets.js";
import { nameWords } from "./listgroups.js";
import { poseFor } from "./posefallback.js";

/** Where a sheet is, as the server sends it with a player (engine: modules/spriteSheetManager.ts). */
export interface SpriteUrl { name: string; templateUrl: string | null; imageUrl: string | null }

// -------------------------------------------------------------- animations

export interface PreviewAnimation {
  /** As the character's sheet names it. */
  name: string;
  /** What the game asks the layers for to show it: a rider is asked to stand or walk, and sits because there is a mount. */
  play: string;
  mounted: boolean;
  /** The directions it is drawn in. None: one picture for all. */
  directions: string[];
}

/** Every animation of a character's sheet, in the sheet's order. */
export function animationsOf(template: any): PreviewAnimation[] {
  return Object.entries<any>(template?.animations ?? {}).map(([name, animation]) => ({
    name,
    play: name.replace(/^mount_(?=(idle|walk)$)/, ""),
    mounted: name.startsWith("mount_"),
    directions: Object.keys(animation?.directions ?? {}),
  }));
}

/** Every direction any of the animations has. */
export const directionsOf = (animations: readonly PreviewAnimation[]): string[] => [...new Set(animations.flatMap((animation) => animation.directions))];

/** "downleft" is "Down left". */
export const directionWords = (direction: string): string => nameWords(direction.replace(/^(up|down)(?=left$|right$)/, "$1 "));

export const ALL_DIRECTIONS = "all";

/** One animation in one direction. */
export interface PreviewCell { id: string; animation: PreviewAnimation; direction: string; label: string }

/** The cells of the grid: each animation in the direction picked, or in every direction it has. */
export function cellsFor(animations: readonly PreviewAnimation[], direction: string): PreviewCell[] {
  return animations.flatMap((animation) => {
    const facings = direction === ALL_DIRECTIONS ? (animation.directions.length ? animation.directions : ["down"]) : [direction];
    return facings.map((facing) => ({
      id: `${animation.name}|${facing}`, animation, direction: facing,
      label: nameWords(animation.name) + (direction === ALL_DIRECTIONS && animation.directions.length ? `, ${directionWords(facing).toLowerCase()}` : ""),
    }));
  });
}

// ------------------------------------------------------------ what is worn

/** A slot whose item is drawn on its wearer. */
export interface WornSlot {
  /** As items name it: "gloves". */
  slot: string;
  /** As sheets and layers name it: "hands". */
  sheetSlot: string;
  /** The field of a player's look that holds its sheet. */
  field: string;
}

const OFF_HAND = "off_hand_weapon";
const fieldOf = (sheetSlot: string): string | undefined =>
  sheetSlot === OFF_HAND ? "armorOffHandWeaponSprite" : (LAYER_SPRITE_KEYS as Record<string, string>)[`armor_${sheetSlot}`];

/** The slots that have a worn look, in the order the server lists its slots. */
export function wornSlots(data: { slots?: string[]; drawnSlots?: Record<string, string> }): WornSlot[] {
  const drawn = data.drawnSlots ?? {}, order = data.slots ?? [];
  const place = (slot: string) => (order.includes(slot) ? order.indexOf(slot) : order.length);
  return Object.keys(drawn).sort((a, b) => place(a) - place(b)).flatMap((slot) => {
    const field = fieldOf(drawn[slot]!);
    return field ? [{ slot, sheetSlot: drawn[slot]!, field }] : [];
  });
}

/** The items that can be worn in one of the slots. */
export function wearable(items: readonly any[], slots: readonly WornSlot[]): any[] {
  const drawn = new Set(slots.map((slot) => slot.slot));
  return items.filter((item) => item?.name && item.type === "equipment" && drawn.has(item.equipment_slot));
}

/** The sheet an item is drawn with: its own, or the one named after it (engine: generateEquipmentSpriteUrl). */
export const sheetNameOf = (item: any): string => String(item?.sprite_sheet || String(item?.name ?? "").toLowerCase());

/** Where a sheet is on the asset server. A mount's frames are those of the sheet all mounts share. */
export function sheetUrl(base: string, name: string, frames = name): SpriteUrl {
  return { name, templateUrl: `${base}/sprite-sheet-template?name=${encodeURIComponent(frames)}`, imageUrl: `${base}/sprite-sheet-image?name=${encodeURIComponent(name)}` };
}

export const MOUNT_FRAMES = "player_mount_base";

// ------------------------------------------------ art that is not in the game

/** The slot of a mount among the own files: no item goes in it. */
export const OWN_MOUNT = ":mount";

/** The frames the game gives a sheet of a slot (asset server: modules/assetloader.ts). */
export const framesOf = (sheetSlot: string): string => (sheetSlot === OWN_MOUNT ? MOUNT_FRAMES : sheetSlot === "helmet" ? "armor_head_base" : "armor_body_base");

/** A file's name without its ending. */
export const baseOf = (fileName: string): string => fileName.replace(/\.[^.]*$/, "");

/** The slot a file goes in: that of the item it is the sheet of, else the one its name speaks of. "" when neither tells. */
export function slotOfFile(fileName: string, slots: readonly WornSlot[], items: readonly any[]): string {
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, ""), name = plain(baseOf(fileName));
  const item = items.find((one) => plain(sheetNameOf(one)) === name);
  if (item && slots.some((slot) => slot.slot === item.equipment_slot)) return item.equipment_slot;
  const spoken = [...slots.flatMap(({ slot, sheetSlot }) => [{ slot, word: plain(slot) }, { slot, word: plain(sheetSlot) }]), { slot: OWN_MOUNT, word: "mount" }];
  // The longest one: "off hand weapon" speaks of a weapon and of hands too.
  return spoken.filter(({ word }) => word && name.includes(word)).sort((a, b) => b.word.length - a.word.length)[0]?.slot ?? "";
}

/** An own file as a sheet the game's code can draw: with the frames of its own, or those of its slot. */
export function ownSheet(base: string, art: { name: string; imageUrl: string; frames: any; version: number }, sheetSlot: string): SpriteUrl {
  const name = `${art.name}#${art.version}`;
  if (art.frames) return { ...art.frames, name, imageSource: art.imageUrl };
  return { ...sheetUrl(base, name, framesOf(sheetSlot)), imageUrl: art.imageUrl };
}

/** The names of all sheets the asset server has a picture of. */
export const sheetNames = (spriteSheets: Record<string, Array<{ name: string }>> | undefined): Set<string> =>
  new Set(Object.values(spriteSheets ?? {}).flat().map((sheet) => sheet.name));

/** The mounts there is a sheet for. */
export function mountsOf(spriteSheets: Record<string, Array<{ name: string }>> | undefined): Array<{ sheet: string; label: string }> {
  return (spriteSheets?.mount ?? []).filter((sheet) => sheet.name.startsWith("mount_"))
    .map((sheet) => ({ sheet: sheet.name, label: nameWords(sheet.name.slice("mount_".length)) }));
}

/** The layer that draws what is worn in a slot. The weapon's layer carries the off hand item too (layeredAnimation.ts). */
export function layerOf(layers: any, sheetSlot: string): any | null {
  const weapon = layers?.armor_weapon;
  if (sheetSlot === OFF_HAND) return (weapon?.offHandOnly ? weapon : weapon?.offHand) ?? null;
  if (sheetSlot === "weapon") return weapon?.offHandOnly ? null : weapon ?? null;
  return layers?.[`armor_${sheetSlot}`] ?? null;
}

// ------------------------------------------------------------- missing art

/** What is wrong with the picture of a sheet, or null: one too small for its frames leaves some of them empty. */
export function pictureProblem(template: any, width: number, height: number): string | null {
  const wide = template.columns * template.frameWidth, high = template.rows * template.frameHeight;
  return width < wide || height < high ? `its picture is ${width} x ${height}, and its frames need ${wide} x ${high}` : null;
}

/** "problem": the art is broken or missing. "hint": it draws nothing there, which may be meant (a leg behind the mount). */
export interface ArtNote { level: "problem" | "hint"; text: string }

export interface PieceArt {
  /** The name of its sheet. */
  sheet: string;
  /** Why it cannot be drawn at all, or null. */
  broken: string | null;
  /** What is wrong with it though it is drawn (pictureProblem), or null. */
  flaw: string | null;
  /** Its sheet's frames. */
  template: any;
}

/**
 * What there is to say about a piece in a cell, or null when it is drawn there as it should be.
 * `drawn`: how many frames its layer has there, and how many of them are empty.
 */
export function artNote(piece: PieceArt, cell: PreviewCell, drawn: { frames: number; empty: number } | null): ArtNote | null {
  const { sheet } = piece, problem = (text: string): ArtNote => ({ level: "problem", text: `${sheet}: ${text}` });
  if (piece.broken) return problem(piece.broken);
  if (!drawn || drawn.frames === 0) return problem("no frames for this animation");
  const animations = piece.template?.animations ?? {}, { name } = cell.animation, own = animations[name];
  if (!own) {
    const other = poseFor(animations, `${name}_${cell.direction}`);
    return problem(other ? `no frames for this animation, drawn as ${nameWords(other.slice(0, other.lastIndexOf("_"))).toLowerCase()}` : "no frames for this animation");
  }
  if (own.directions && !own.directions[cell.direction]) return problem("no frames for this direction, drawn in another");
  if (piece.flaw && drawn.empty > 0) return problem(piece.flaw);
  if (drawn.empty === drawn.frames) return { level: "hint", text: `${sheet}: nothing drawn here` };
  if (drawn.empty > 0) return { level: "hint", text: `${sheet}: ${drawn.empty} of ${drawn.frames} frames are empty` };
  return null;
}

// ------------------------------------------------------------------ frames

/** The part of a layer that says which frame it is on. */
export interface Playing { frames: Array<{ delay: number }>; currentFrame: number; lastFrameTime: number }

/** What a frame without a time is shown for, as in updateLayeredAnimation. */
const delayOf = (layer: Playing, frame: number): number => layer.frames[frame]?.delay || 125;
const moving = (layers: readonly Playing[]): Playing[] => layers.filter((layer) => layer.frames.length > 1);

/** When the next layer changes its frame, on the layers' clock. Null when none ever does. */
export function nextFrameAt(layers: readonly Playing[]): number | null {
  const all = moving(layers);
  return all.length ? Math.min(...all.map((layer) => layer.lastFrameTime + delayOf(layer, layer.currentFrame))) : null;
}

/** Takes the layers back to the picture before the one they show, and gives the time it began. Null when nothing moves. */
export function stepBack(layers: readonly Playing[]): number | null {
  const all = moving(layers);
  if (!all.length) return null;
  const before = (layer: Playing) => (layer.currentFrame + layer.frames.length - 1) % layer.frames.length;
  const shownSince = Math.max(...all.map((layer) => layer.lastFrameTime));
  const to = Math.max(...all.map((layer) => (layer.lastFrameTime < shownSince ? layer.lastFrameTime : layer.lastFrameTime - delayOf(layer, before(layer)))));
  for (const layer of all) {
    if (layer.lastFrameTime <= to) continue;
    layer.currentFrame = before(layer);
    layer.lastFrameTime -= delayOf(layer, layer.currentFrame);
  }
  return to;
}

/** "Body frame 2 of 3, head frame 1 of 2": where the character is in its animation. */
export function frameWords(layers: Record<string, Playing | null | undefined>): string {
  return nameWords(["mount", "body", "head"].flatMap((name) => {
    const layer = layers[name];
    return layer?.frames.length ? [`${name} frame ${layer.currentFrame + 1} of ${layer.frames.length}`] : [];
  }).join(", "));
}

/** The part of a frame that is not empty, in its own pixels. */
export interface Box { left: number; top: number; right: number; bottom: number }

/** A frame as it is drawn (layercanvas.ts, drawLayers): its middle at a point, moved by its offset. `box` is null for an empty one. */
export interface DrawnFrame { width: number; height: number; offset?: { x: number; y: number }; box: Box | null }

/** How far the frames reach from the point they are drawn at, to each side. */
export function extentOf(frames: readonly DrawnFrame[]): Box {
  const far: Box = { left: 0, top: 0, right: 0, bottom: 0 };
  for (const { width, height, offset, box } of frames) {
    if (!box) continue;
    const x = Math.round((offset?.x || 0) - width / 2), y = Math.round((offset?.y || 0) - height / 2);
    far.left = Math.max(far.left, -(x + box.left));
    far.top = Math.max(far.top, -(y + box.top));
    far.right = Math.max(far.right, x + box.right);
    far.bottom = Math.max(far.bottom, y + box.bottom);
  }
  return far;
}

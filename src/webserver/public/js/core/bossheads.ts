// The bosses of a dungeon on its world map: each its own head, with the helmet it wears.
import { initializeLayeredAnimation } from "./layeredAnimation.js";
import { getCachedImage } from "./images.js";
import { grayCopy } from "./graycopy.js";
import { drawHead, drawWhole } from "./portrait.js";
import type { BossMark } from "./worldmapdata.js";

/** The side of a head on the map (px). */
export const HEAD_SIZE = 40;
/** The px of the canvas a head is kept on: that of its art, so it stays sharp when it is drawn larger. */
const ART = 64;

interface Head { canvas: HTMLCanvasElement; state: "loading" | "ready" | "missing"; anim: any; gray?: HTMLCanvasElement | null }
/** By what a head is drawn from: two bosses who look the same share one. */
const heads = new Map<string, Head>();

function headOf(boss: Pick<BossMark, "sprite">): Head | null {
  const sprite = boss.sprite;
  if (!sprite) return null;
  const key = JSON.stringify([sprite.type, sprite.head?.imageUrl, sprite.helmet?.imageUrl, sprite.body?.imageUrl]);
  let head = heads.get(key);
  if (!head) {
    const made: Head = { canvas: Object.assign(document.createElement("canvas"), { width: ART, height: ART }), state: "loading", anim: null };
    heads.set(key, (head = made));
    if (sprite.head) {
      const none = [null, null, null, null, null, null, null] as const;
      initializeLayeredAnimation(null, null, sprite.head, sprite.helmet ?? null, ...none, "idle_down")
        .then((anim) => { made.anim = anim; }, () => { made.state = "missing"; });
    } else if (!sprite.body?.imageUrl) made.state = "missing";
  }
  if (head.state === "loading") {
    const g = head.canvas.getContext("2d");
    if (g) {
      g.clearRect(0, 0, ART, ART);
      g.imageSmoothingEnabled = false;
      if (sprite.head ? head.anim && drawHead(g, head.anim, ART) : drawWhole(g, getCachedImage(sprite.body!.imageUrl), ART)) head.state = "ready";
    }
  }
  return head.state === "ready" ? head : null;
}

/** The head as a picture of its own, ART px square, to show in a window; null when there is none, or not yet. */
export const headPicture = (sprite: BossMark["sprite"]): HTMLCanvasElement | null => headOf({ sprite })?.canvas ?? null;

/** Draws a boss' head round (x, y); one that is dead is gray and faint. False when there is none to draw, or not yet. */
export function drawBossHead(ctx: CanvasRenderingContext2D, boss: BossMark, x: number, y: number): boolean {
  const head = headOf(boss);
  if (!head) return false;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (boss.dead) {
    ctx.globalAlpha *= 0.55;
  } else {
    ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
    ctx.shadowBlur = 5;
  }
  const picture = boss.dead ? (head.gray ??= grayCopy(head.canvas, ART, ART)) ?? head.canvas : head.canvas;
  ctx.drawImage(picture, Math.round(x - HEAD_SIZE / 2), Math.round(y - HEAD_SIZE / 2), HEAD_SIZE, HEAD_SIZE);
  ctx.restore();
  return true;
}

import { NAME_OUTLINE, inScreenPixels, nameFont, nameLine, titleFont, titleLineAt } from "./namesize.js";

// The name of an NPC and the title under it, in the colors and at the distance of a creature's (creature.ts).

/** A title as it is shown, "<Innkeeper>", or nothing. Brackets typed around it are not doubled. */
export function titleLine(title: unknown): string {
  const said = String(title ?? "").trim().replace(/^<(.*)>$/, "$1").trim();
  return said ? `<${said}>` : "";
}

/** How far a drawn plate reaches from the x it is centered on, and how far below the y it is drawn at, in world pixels. */
export type PlateReach = { half: number; below: number };

/** The top of the letters is at (x, y) in the world, which is drawn at `zoom`. */
export function drawNpcPlate(context: CanvasRenderingContext2D, npc: { name?: string | null; subname?: string | null }, x: number, y: number, zoom: number): PlateReach | null {
  const name = npc.name?.trim() ? npc.name : "";
  const title = titleLine(npc.subname);
  if (!name && !title) return null;
  let half = 0;
  context.save();
  context.textAlign = "center";
  context.shadowColor = "black";
  context.shadowOffsetX = 0;
  context.strokeStyle = NAME_OUTLINE;
  const line = (text: string, font: string, color: string, blur: number, at: number) => {
    context.font = font;
    half = Math.max(half, context.measureText(text).width / 2);
    context.fillStyle = color;
    context.shadowBlur = blur;
    context.strokeText(text, 0, at);
    context.fillText(text, 0, at);
  };
  inScreenPixels(context, x, y, zoom, () => {
    if (name) line(name, nameFont(), "gold", 2, nameLine());
    if (title) line(title, titleFont(), "#c9a655", 1, name ? titleLineAt() : nameLine());
  });
  context.restore();
  // The lowest line's baseline, and its descenders under it.
  return { half: half / zoom, below: (name && title ? titleLineAt() : nameLine()) / zoom + 4 };
}

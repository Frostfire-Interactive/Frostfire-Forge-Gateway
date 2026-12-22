// The name of an NPC and the title under it, in the colors and at the distance of a creature's (creature.ts).

/** A title as it is shown, "<Innkeeper>", or nothing. Brackets typed around it are not doubled. */
export function titleLine(title: unknown): string {
  const said = String(title ?? "").trim().replace(/^<(.*)>$/, "$1").trim();
  return said ? `<${said}>` : "";
}

/** How far a drawn plate reaches from the x it is centered on, and how far below the y it is drawn at. */
export type PlateReach = { half: number; below: number };

export function drawNpcPlate(context: CanvasRenderingContext2D, npc: { name?: string | null; subname?: string | null }, x: number, y: number): PlateReach | null {
  const name = npc.name?.trim() ? npc.name : "";
  const title = titleLine(npc.subname);
  if (!name && !title) return null;
  let half = 0;
  context.save();
  context.textAlign = "center";
  context.shadowColor = "black";
  context.shadowOffsetX = 0;
  context.strokeStyle = "black";
  const line = (text: string, font: string, color: string, blur: number, at: number) => {
    context.font = font;
    half = Math.max(half, context.measureText(text).width / 2);
    context.fillStyle = color;
    context.shadowBlur = blur;
    context.strokeText(text, x, at);
    context.fillText(text, x, at);
  };
  if (name) line(name, "14px 'Comic Relief'", "gold", 2, y);
  if (title) line(title, "12px 'Comic Relief'", "#c9a655", 1, name ? y + 16 : y);
  context.restore();
  // The lowest line's baseline, and its descenders under it.
  return { half, below: (name && title ? 16 : 0) + 4 };
}

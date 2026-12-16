// The name of an NPC and the title under it, in the colors and at the distance of a creature's (creature.ts).

/** A title as it is shown, "<Innkeeper>", or nothing. Brackets typed around it are not doubled. */
export function titleLine(title: unknown): string {
  const said = String(title ?? "").trim().replace(/^<(.*)>$/, "$1").trim();
  return said ? `<${said}>` : "";
}

export function drawNpcPlate(context: CanvasRenderingContext2D, npc: { name?: string | null; subname?: string | null }, x: number, y: number): void {
  const name = npc.name?.trim() ? npc.name : "";
  const title = titleLine(npc.subname);
  if (!name && !title) return;
  context.save();
  context.textAlign = "center";
  context.shadowColor = "black";
  context.shadowOffsetX = 0;
  context.strokeStyle = "black";
  const line = (text: string, font: string, color: string, blur: number, at: number) => {
    context.font = font;
    context.fillStyle = color;
    context.shadowBlur = blur;
    context.strokeText(text, x, at);
    context.fillText(text, x, at);
  };
  if (name) line(name, "14px 'Comic Relief'", "gold", 2, y);
  if (title) line(title, "12px 'Comic Relief'", "#c9a655", 1, name ? y + 16 : y);
  context.restore();
}

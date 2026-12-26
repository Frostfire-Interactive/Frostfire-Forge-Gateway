// Colors as the canvas takes them, as numbers.

export type Rgba = readonly [red: number, green: number, blue: number, alpha: number];

const KEPT = 2000;
const known = new Map<string, Rgba | null>();

/** Red, green and blue of 0 to 255 and alpha of 0 to 1. Null for what is no color. */
export function colorOf(color: string): Rgba | null {
  const have = known.get(color);
  if (have !== undefined) return have;
  if (known.size >= KEPT) known.clear();
  const made = read(color) ?? resolved(color);
  known.set(color, made);
  return made;
}

function read(color: string): Rgba | null {
  const text = color.trim();
  if (/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text)) {
    const digits = text.slice(1), pairs = digits.length < 6 ? [...digits].map((d) => d + d) : digits.match(/../g)!;
    const [r, g, b, a = 255] = pairs.map((p) => parseInt(p, 16));
    return [r!, g!, b!, a / 255];
  }
  const parts = /^rgba?\(([^()]*)\)$/i.exec(text)?.[1]!.split(/[\s,/]+/).filter(Boolean);
  if (!parts || parts.length < 3 || parts.length > 4) return null;
  const numbers = parts.map((p, i) => (p.endsWith("%") ? (parseFloat(p) / 100) * (i < 3 ? 255 : 1) : Number(p)));
  if (numbers.some((n) => !Number.isFinite(n))) return null;
  const [r, g, b, a = 1] = numbers, within = (n: number) => Math.min(255, Math.max(0, Math.round(n)));
  return [within(r!), within(g!), within(b!), Math.min(1, Math.max(0, a))];
}

let probe: CanvasRenderingContext2D | null = null;

/** Any other way to write a color (a name, hsl) is read by a canvas. */
function resolved(color: string): Rgba | null {
  if (typeof document === "undefined") return null;
  probe ??= document.createElement("canvas").getContext("2d");
  if (!probe) return null;
  // (what is no color leaves the one before)
  probe.fillStyle = "#000001";
  probe.fillStyle = color;
  const first = String(probe.fillStyle);
  probe.fillStyle = "#000002";
  probe.fillStyle = color;
  return first === String(probe.fillStyle) ? read(first) : null;
}

// Text shadows in Safari. Our fonts have one weight, so the browser makes bold letters by drawing them twice, a little
// apart, and Safari draws a blurred shadow with each of the two: twice as dark, and the second on top of the first letters.
// Several shadows on one text are drawn one by one from beside it, and come out smeared. What it draws right is one shadow
// without a blur, and a line round the letters. So in Safari every shadow is made one of the two, here and nowhere else:
// a window needs no rules of its own for an iPhone.
import { isWebkit } from "./renderpath.js";

export const SAFARI: boolean = typeof navigator !== "undefined" && isWebkit(navigator.userAgent);

interface Shadow { x: number; y: number; blur: number; color: string }
/** What a text's shadows become: one without a blur, or a line round the letters `line` px wide (half of it is outside them). */
export interface SafariText { shadow: string; line: number; color: string }

/** How dark a shadow is without its blur, to look as it did with it. */
export const softened = (blur: number): number => 1 / (1 + 0.35 * Math.max(0, blur));

/** A color with its alpha times `by`; one that cannot be read stays as it is. */
export function faded(color: string, by: number): string {
  const part = (n: number) => +(n * by).toFixed(3);
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/i.exec(color);
  if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${part(rgb[4] === undefined ? 1 : Number(rgb[4]))})`;
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
    return `rgba(${[0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)).join(", ")}, ${part(1)})`;
  }
  return color.toLowerCase() === "black" ? `rgba(0, 0, 0, ${part(1)})` : color;
}

/** The shadows of a text-shadow value; null when one cannot be read (a var(), a length not in px). */
function shadowsOf(value: string): Shadow[] | null {
  const out: Shadow[] = [];
  for (const one of value.split(/,(?![^(]*\))/)) {
    const lengths: number[] = [];
    const color = one.replace(/\([^)]*\)|(?<![\w#.-])-?[\d.]+(?:px)?(?![\w%.])/g, (found) => {
      if (found.startsWith("(")) return found;
      lengths.push(parseFloat(found));
      return " ";
    }).trim();
    if (lengths.length < 2 || lengths.some(Number.isNaN) || !color || /\s|var\(/.test(color.replace(/\([^)]*\)/, ""))) return null;
    out.push({ x: lengths[0]!, y: lengths[1]!, blur: lengths[2] ?? 0, color });
  }
  return out;
}

const within = (n: number, most: number) => Math.max(-most, Math.min(most, n));

/** What Safari is given for a text-shadow value; null for one it draws right, or that is not to be touched. */
export function safariText(value: string): SafariText | null {
  const shadows = shadowsOf(value.trim());
  if (!shadows?.length) return null;
  const all = shadows.length > 1 && shadows.some((s) => s.x < 0 || s.y < 0 || (s.x === 0 && s.y === 0)), first = shadows[0]!;
  if (all || (first.x === 0 && first.y === 0 && first.blur > 0)) {
    // on every side of the letters: a line round them, as far out as the shadows without a blur stood
    const hard = shadows.filter((s) => s.blur === 0), from = hard.length ? hard : shadows;
    const line = hard.length ? 2 * Math.max(...hard.map((s) => Math.min(1, Math.max(Math.abs(s.x), Math.abs(s.y))))) : 1.5;
    return { shadow: "none", line, color: faded(from[0]!.color, hard.length ? 1 : 0.8) };
  }
  if (shadows.length === 1 && first.blur === 0) return null;
  const most = first.blur > 0 ? 1 : Infinity;
  return { shadow: `${within(first.x, most)}px ${within(first.y, most)}px 0 ${faded(first.color, softened(first.blur))}`, line: 0, color: "transparent" };
}

/** A text-shadow declaration for styles written in code. */
export function textShadowCss(value: string, safari = SAFARI): string {
  const made = safari ? safariText(value) : null;
  if (!made) return `text-shadow:${value};`;
  return `text-shadow:${made.shadow};-webkit-text-stroke:${made.line}px ${made.color};paint-order:stroke fill;`;
}

/** Rewrites the shadows of a list of rules. Every rule with a shadow says its line too, none included: it is handed down to
 *  what is inside, as a shadow is, and has to end where the shadow would. */
export function rewriteRules(rules: Iterable<any>): number {
  let changed = 0;
  for (const rule of rules) {
    const style = rule.style, value: string = style?.getPropertyValue("text-shadow") ?? "";
    if (value && !style.getPropertyValue("-webkit-text-stroke-width")) {
      const made = safariText(value), priority = style.getPropertyPriority("text-shadow");
      if (made) {
        style.setProperty("text-shadow", made.shadow, priority);
        changed++;
      }
      if (!/^(inherit|unset)$/.test(value)) {
        style.setProperty("-webkit-text-stroke", made?.line ? `${made.line}px ${made.color}` : "0px transparent", priority);
        if (made?.line) style.setProperty("paint-order", "stroke fill", priority);
      }
    }
    if (rule.cssRules) changed += rewriteRules(rule.cssRules);
  }
  return changed;
}

function rewriteSheets(): void {
  for (const sheet of document.styleSheets) {
    try {
      rewriteRules(sheet.cssRules);
    } catch {
      // (another site's sheet, which cannot be read: the fonts')
    }
  }
}

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Text on a canvas (names, cast bars, what is said) goes the same way: its shadow is drawn first, as letters without a blur,
 *  and one that lies evenly round them as a line. */
export function drawTextRight(pen: Pen, draw: (stroked: boolean) => void, stroked: boolean): void {
  const { shadowBlur: blur, shadowOffsetX: x, shadowOffsetY: y, shadowColor: color } = pen;
  if ((!blur && !x && !y) || /^(transparent|rgba\(0, 0, 0, 0\))$/.test(color)) return draw(stroked);
  pen.save();
  pen.shadowColor = "transparent";
  const at = pen.getTransform(), scale = Math.hypot(at.a, at.b) || 1;
  pen.save();
  pen.fillStyle = pen.strokeStyle = color;
  if (x || y) {
    // (a canvas has its shadows in px of its own, whatever it is scaled by)
    pen.setTransform(at.a, at.b, at.c, at.d, at.e + x, at.f + y);
    pen.globalAlpha *= softened(blur / scale);
    draw(stroked);
  } else {
    pen.lineWidth = (stroked ? pen.lineWidth : 0) + blur / scale;
    pen.lineJoin = "round";
    pen.globalAlpha *= 0.45;
    draw(true);
  }
  pen.restore();
  draw(stroked);
  pen.restore();
}

function patchCanvas(kind: { prototype: any } | undefined): void {
  if (!kind) return;
  const { fillText, strokeText } = kind.prototype;
  const drawn = (stroked: boolean) => function (this: Pen, ...words: unknown[]) {
    drawTextRight(this, (line) => (line ? strokeText : fillText).apply(this, words), stroked);
  };
  kind.prototype.fillText = drawn(false);
  kind.prototype.strokeText = drawn(true);
}

if (SAFARI && typeof document !== "undefined") {
  rewriteSheets();
  patchCanvas((globalThis as any).CanvasRenderingContext2D);
  patchCanvas((globalThis as any).OffscreenCanvasRenderingContext2D);
}

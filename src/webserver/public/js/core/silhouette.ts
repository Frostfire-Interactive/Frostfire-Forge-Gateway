import { figureOf, type FigurePart } from "./charactershadow.js";

// The player's own character behind a roof, a wall or a tree: where that covers them, their figure is laid over it as one dark
// shape, so it is seen where they stand.

/** The color of the shape, and how much it hides what is under it. */
const COLOR = "#0b0e1a", MUCH = 0.75;

interface Shape { canvas: HTMLCanvasElement; x: number; y: number }
/** One for each step of a walk; all go when there are too many. */
const KEPT = 200;
const shapes = new Map<string, Shape>();
const names = new WeakMap<object, number>();
let next = 0;
const nameOf = (image: object): number => {
  let name = names.get(image);
  if (name === undefined) names.set(image, (name = ++next));
  return name;
};

function make(parts: FigurePart[]): Shape {
  const x = Math.min(...parts.map((p) => p.left)), y = Math.min(...parts.map((p) => p.top));
  const width = Math.max(...parts.map((p) => p.left + p.width)) - x, height = Math.max(...parts.map((p) => p.top + p.height)) - y;
  const canvas = Object.assign(document.createElement("canvas"), { width, height }), g = canvas.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  for (const p of parts) g.drawImage(p.image, p.left - x, p.top - y, p.width, p.height);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = COLOR;
  g.fillRect(0, 0, width, height);
  return { canvas, x, y };
}

/** Draws the figure of a character's layers, with the middle of their frames at (x, y), on what is on `context` already and nowhere else. */
export function drawSilhouette(context: CanvasRenderingContext2D, layers: any[], x: number, y: number): void {
  const parts = figureOf(layers, 0).map((p) => ({ ...p, left: Math.round(p.left), top: Math.round(p.top) }));
  if (parts.length === 0) return;
  const key = parts.map((p) => `${nameOf(p.image)},${p.left},${p.top}`).join();
  let shape = shapes.get(key);
  if (!shape) {
    if (shapes.size >= KEPT) shapes.clear();
    shapes.set(key, (shape = make(parts)));
  }
  const { globalCompositeOperation, globalAlpha } = context;
  context.globalCompositeOperation = "source-atop";
  context.globalAlpha = MUCH;
  context.drawImage(shape.canvas, x + shape.x, y + shape.y);
  context.globalCompositeOperation = globalCompositeOperation;
  context.globalAlpha = globalAlpha;
}

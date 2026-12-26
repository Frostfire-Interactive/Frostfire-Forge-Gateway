import type { Directions, Facing } from "./facing.js";

// A particle's position by facing (facing.ts) as the particle editor edits it. No DOM, so the tests load it alone.

export const FACINGS = ["up", "down", "left", "right"] as const;
/** One facing in the form. The place is kept while another choice is made, so going back to it loses nothing. */
export interface FacingChoice { mode: "normal" | "own" | "hidden"; x: number | null; y: number | null }

const real = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export function facingForm(directions: Directions | null): Record<Facing, FacingChoice> {
  const choice = (way: Facing): FacingChoice => {
    const at = directions?.[way];
    return at ? { mode: "own", ...at } : { mode: at === null ? "hidden" : "normal", x: 0, y: 0 };
  };
  return { up: choice("up"), down: choice("down"), left: choice("left"), right: choice("right") };
}

/** What is stored for the form's choices: null when every way uses the normal position. */
export function facingDirections(form: Record<Facing, FacingChoice>): Directions | null {
  const kept: Directions = {};
  for (const way of FACINGS) {
    const { mode, x, y } = form[way];
    if (mode !== "normal") kept[way] = mode === "own" ? { x: real(x), y: real(y) } : null;
  }
  return Object.keys(kept).length ? kept : null;
}

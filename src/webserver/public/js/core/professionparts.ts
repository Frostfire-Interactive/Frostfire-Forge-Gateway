import { skillShare, type Need } from "./professionrules.js";

// The pieces the professions window (professions.ts) and the trainer window (trainer.ts) share.

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text) made.innerText = text;
  return made;
}

/** A skill of its limit as a green bar, with `label` and the numbers in it. */
export function skillBar({ skill, cap }: { skill: number; cap: number }, label: string): HTMLElement {
  const bar = el("div", "profession-bar");
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-label", label);
  bar.setAttribute("aria-valuemin", "0");
  bar.setAttribute("aria-valuemax", String(cap));
  bar.setAttribute("aria-valuenow", String(skill));
  const fill = el("div", "profession-fill");
  fill.style.width = `${skillShare({ skill, cap })}%`;
  bar.append(fill, el("span", "", `${label} ${skill} / ${cap}`));
  return bar;
}

/** All that training asks for, each said to be met or not. Null when it asks for nothing. */
export function needsLine(needs: Need[] | undefined): HTMLElement | null {
  if (!needs?.length) return null;
  const line = el("span", "profession-needs", "Requires");
  // the mark says it too, for a player who cannot tell the colors apart
  for (const need of needs) line.append(el("span", `profession-need${need.met ? " met" : ""}`, `${need.met ? "✓" : "✕"} ${need.text}`));
  return line;
}

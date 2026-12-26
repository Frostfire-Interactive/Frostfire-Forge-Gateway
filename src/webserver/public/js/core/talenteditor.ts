import {
  blankOption, blankTalent, canonicalTree, freePlace, gateRowNear, joinTalents, labelOf, moveTo, putTalent, removeTalent, shapeEntry, TALENT_WORDS, unjoinTalents, writeText,
  type Talent, type TalentData, type TalentOption, type TalentTree,
} from "./classeditorrules.js";
import { blankEntry, entryName, fillShown, freeTypes, openOptions, typeRule, usedFields, type EffectTypeRule, type Entry } from "./effectrules.js";
import { ruleField, type RuleForm } from "./ruleform.js";
import { allowedPicks, gateLeft, isFull, isOpen, linesOf, shapeOf, spent, withoutPoint, withPoint, wordsAt, type TalentPicks } from "./talentrules.js";
import type { AssetOption, Field } from "./toolfields.js";
import { button, el, icon, iconButton, openDialog, segments, tooltip, type IconName } from "./toolkit.js";

// The Talents tab of an open subclass in the class editor. The tree is drawn as players see it and changed by hand: talents
// are dragged to their places, lines are pulled from one to another, gates are pulled up and down. What is picked is
// written beside it, in the very box players read. "Try it" spends points in the tree as a player would.

export interface TalentForm {
  tree: TalentTree;
  data: TalentData;
  /** Another one: the steps to undo are of another tree. */
  key: string;
  spells(): AssetOption[];
  particles: string[];
  /** The problems by field, those of entries that moved taken out in place. */
  errors: Record<string, string>;
  field(field: Field, target: object, path: string, onChange?: () => void): HTMLElement;
  problem(message: string): HTMLElement;
  /** Something typed changed: there is something to save, and the page stays as it is. */
  touched(path: string): void;
  /** Something else changed: the page is drawn again. */
  changed(): void;
  /** Only what is picked changed. */
  redraw(): void;
  /** Lets one be picked from pictures. */
  pick(title: string, options: AssetOption[], onPick: (value: string) => void, current?: string): void;
}

const CELL = 56, SVG = "http://www.w3.org/2000/svg";
let form: TalentForm;
let board: HTMLElement | null = null;
let picked: string | null = null;
/** Which of the two talents of a pick is written beside the tree. */
let side = 0;
let trying = false, tryPoints = 20, tryPicks: TalentPicks = {};

// -------------------------------------------------------------- undo

let key = "", now = "";
let undone: string[] = [], redone: string[] = [];

/** Takes note of the tree as it is. What was typed in between is one step. */
function remember(): void {
  const is = canonicalTree(form.tree);
  if (form.key !== key) {
    key = form.key;
    undone = [];
    redone = [];
    picked = null;
    trying = false;
    tryPicks = {};
  } else if (is !== now) {
    undone.push(now);
    if (undone.length > 100) undone.shift();
    redone = [];
  }
  now = is;
}

function step(from: string[], to: string[]): void {
  remember();
  const next = from.pop();
  if (next === undefined) return;
  to.push(now);
  now = next;
  Object.assign(form.tree, JSON.parse(next));
  change();
}

function change(): void {
  // (positions may have changed, so problems reported by position no longer line up)
  for (const path of Object.keys(form.errors)) if (path.startsWith("talents")) delete form.errors[path];
  form.changed();
}

// ------------------------------------------------------------ pictures

const iconUrl = (name: unknown): string | null => form.data.icons?.find((i) => i.name === name)?.icon ?? null;
const spellUrl = (name: unknown): string | null => form.spells().find((s) => s.value === name)?.image ?? null;

/** The picture of a talent: its own, else that of the spell it teaches or is about, else the one for none. */
const urlOf = (o: TalentOption): string | null =>
  (o.icon ? iconUrl(o.icon) : spellUrl(o.spells[0]?.spell) ?? spellUrl(o.rules.find((r) => r.spell)?.spell)) ?? iconUrl("missing_icon");

function picture(url: string | null, fallback: IconName = "sparkle"): Element {
  if (!url) return icon(fallback, 18);
  const img = el("img");
  img.src = url;
  img.alt = "";
  img.draggable = false;
  return img;
}

const STAT_ICONS: Record<string, IconName> = { damage_dealt: "sword", damage_taken: "shield", healing_done: "heart", health: "heart", stamina: "droplet", armor: "shield", avoidance: "wind", cast_time: "clock", critical_chance: "target", critical_damage: "bolt" };
const TYPE_ICONS: Record<string, IconName> = { stat: "pulse", spell_power: "flame", spell_cooldown: "restart", spell_cast: "clock", spell_cost: "droplet", spell_duration: "history", spell_range: "target",
  spell_effect: "bolt", spell_when: "clock", while_casting: "pulse", dot_brings: "droplet", adds_slow: "snowflake", adds_drain: "heart", adds_absorbtion: "shield", adds_stun: "stop", adds_splash: "layers", adds_again: "redo",
  adds_also_cast: "wand", adds_modifier: "pulse", adds_ready_spell: "bolt", adds_overheal: "shield", adds_on_break: "shield", adds_cleanse: "eraser", adds_chain: "link", adds_step: "move", adds_push: "move", adds_damage_over_time: "droplet", adds_heal_over_time: "heart",
  full_resource: "bolt", dot_stacks: "layers", minion_trait: "wand", more_healing_to: "heart", adds_drifts: "move", adds_afterwards: "history", adds_also_lands: "wand", adds_counts_as: "link", hurt_near: "bolt", spell_moves: "move", spell_at_area: "layers", adds_extend: "history", adds_pierces: "target", adds_struck: "shield", adds_shares_healing: "heart", adds_joins: "wand",
  when_struck: "shield", when_hurt: "shield", answers_more: "shield", heal_harms: "bolt", link_alone: "link", link_moves: "link", link_weakens: "link" };
const iconOfRule = (rule: Entry): IconName => STAT_ICONS[String(rule.stat)] ?? TYPE_ICONS[rule.type] ?? "sparkle";

// ---------------------------------------------------------- the pointer

interface Drag { move(event: PointerEvent): void; drop(event: PointerEvent): void; end(): void; click?(): void }

/** Follows the pointer from a press until it lets go. A press that does not move is a click. Escape gives up. */
function follow(down: PointerEvent, drag: Drag): void {
  if (down.button !== 0) return;
  down.preventDefault();
  down.stopPropagation();
  let moved = false;
  const move = (event: PointerEvent) => {
    if (!moved && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < 4) return;
    moved = true;
    document.body.classList.add("ce-dragging");
    drag.move(event);
  };
  const over = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", over);
    window.removeEventListener("keydown", esc, true);
    document.body.classList.remove("ce-dragging");
    drag.end();
  };
  const up = (event: PointerEvent) => {
    over();
    if (moved) drag.drop(event);
    else drag.click?.();
  };
  const esc = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    over();
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", over);
  window.addEventListener("keydown", esc, true);
}

const at = (event: { clientX: number; clientY: number }): { x: number; y: number } => {
  const box = board!.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
};
/** The place of the grid under the pointer. */
function placeAt(event: { clientX: number; clientY: number }): { row: number; column: number } | null {
  if (!board?.isConnected) return null;
  const { x, y } = at(event), row = Math.floor(y / CELL) + 1, column = Math.floor(x / CELL) + 1;
  return row >= 1 && row <= Number(board.dataset.rows) && column >= 1 && column <= form.data.talentLimits!.columns ? { row, column } : null;
}
const nodeAt = (place: { row: number; column: number } | null): Talent | undefined => place ? form.tree.nodes.find((n) => n.row === place.row && n.column === place.column) : undefined;
const middle = (n: { row: number; column: number }) => ({ x: (n.column - 0.5) * CELL, y: (n.row - 0.5) * CELL });

/** Marks the place a drop would go to. */
function mark(place: { row: number; column: number } | null, kind = ""): void {
  const spot = board?.querySelector<HTMLElement>(".ce-spot");
  if (!spot) return;
  spot.hidden = !place;
  spot.className = `ce-spot ${kind}`.trim();
  if (place) spot.style.transform = `translate(${(place.column - 1) * CELL}px, ${(place.row - 1) * CELL}px)`;
}

// ------------------------------------------------------------- new parts

type Piece = "passive" | "spell" | "choice" | "gate";

/** Puts a new part on the tree. A talent that teaches a spell asks which first. `from`: joined to that one. */
function put(piece: Piece, place: { row: number; column: number } | null, from?: Talent): void {
  const { tree, data } = form, limits = data.talentLimits!;
  if (piece === "gate") {
    if (tree.gates.length >= limits.gates) return;
    const last = tree.gates[tree.gates.length - 1], row = gateRowNear(tree, place?.row ?? (last ? Number(last.row) + 3 : 5), limits.rows);
    if (row === null) return;
    tree.gates.push({ row, points: Math.max(1, last ? Number(last.points) + 10 : 8) });
    tree.gates.sort((a, b) => Number(a.row) - Number(b.row));
    return change();
  }
  const beside = tree.nodes.find((n) => n.id === picked) ?? tree.nodes[tree.nodes.length - 1];
  const spot = place && !nodeAt(place) ? place : beside ? freePlace(tree, beside, limits) : { row: 1, column: Math.ceil(limits.columns / 2) };
  if (!spot) return;
  const add = (fill?: (made: Talent) => void) => {
    const made = blankTalent(tree, spot.row, spot.column);
    fill?.(made);
    putTalent(tree, made);
    if (from) joinTalents(from, made);
    picked = made.id;
    side = 0;
    change();
  };
  if (piece === "choice") add((made) => { made.options = [blankOption("New choice"), blankOption("New choice")]; });
  else if (piece === "spell") pickSpell("Which spell does it teach?", (spell) => add((made) => teach(made.options[0], spell)));
  else add();
}

const pickSpell = (title: string, then: (spell: string) => void, current?: string): void => form.pick(title, form.spells(), then, current);

function teach(o: TalentOption, spell: string): void {
  if (o.spells.some((e) => e.spell === spell)) return;
  o.spells.push({ spell, level: 1 });
  if (/^New (talent|choice)$/.test(o.name) || !o.name) o.name = labelOf(spell).slice(0, form.data.talentLimits!.name);
}

function palette(): HTMLElement {
  const box = el("div", "ce-palette"), limits = form.data.talentLimits!;
  for (const [piece, label, about] of [
    ["passive", "Passive", "Always on"], ["spell", "Spell", "Teaches a spell"], ["choice", "Choice", "One of two"], ["gate", "Gate", "Opens after so many points"],
  ] as const) {
    const tile = el("button", "ce-piece");
    tile.type = "button";
    tile.append(el("span", `ce-piece-shape is-${piece}`), el("span", "", label));
    tooltip(tile, `${about}. Drag it onto the tree, or click.`);
    if (piece === "gate" && form.tree.gates.length >= limits.gates) tile.disabled = true;
    let ghost: HTMLElement | null = null;
    tile.addEventListener("pointerdown", (down) => {
      if (tile.disabled) return;
      follow(down, {
        move(event) {
          if (!ghost) document.body.append(ghost = el("span", `ce-ghost ce-piece-shape is-${piece}`));
          ghost.style.left = `${event.clientX}px`;
          ghost.style.top = `${event.clientY}px`;
          const place = placeAt(event);
          mark(place, piece === "gate" ? "is-gate" : nodeAt(place) ? "is-taken" : "");
        },
        drop(event) {
          const place = placeAt(event);
          if (place && (piece === "gate" || !nodeAt(place))) put(piece, place);
        },
        end() { ghost?.remove(); ghost = null; mark(null); },
        click: () => put(piece, null),
      });
    });
    // (Enter and space, which send no pointer)
    tile.addEventListener("click", (event) => { if (event.detail === 0) put(piece, null); });
    box.append(tile);
  }
  return box;
}

// -------------------------------------------------------------- the tree

function drawLine(lines: SVGElement, a: { x: number; y: number }, b: { x: number; y: number }, cls: string): SVGLineElement {
  const line = document.createElementNS(SVG, "line");
  line.setAttribute("class", cls);
  moveLine(line, a, b);
  lines.append(line);
  return line;
}
function moveLine(line: SVGLineElement, a: { x: number; y: number }, b: { x: number; y: number }): void {
  for (const [name, value] of [["x1", a.x], ["y1", a.y], ["x2", b.x], ["y2", b.y]] as const) line.setAttribute(name, String(value));
}

/** The rows drawn: with room under the last talent to go on. */
function rowsShown(): number {
  const { tree, data } = form, last = Math.max(0, ...tree.nodes.map((n) => n.row), ...tree.gates.map((g) => Number(g.row) || 0));
  return trying ? Math.max(1, last) : Math.min(data.talentLimits!.rows, Math.max(7, last + 2));
}

function drawBoard(): HTMLElement {
  const { tree, data } = form, columns = data.talentLimits!.columns, rows = rowsShown();
  const paper = el("div", "ce-paper"), field = board = el("div", `ce-board${trying ? " is-trying" : ""}`);
  field.dataset.rows = String(rows);
  field.style.width = `${columns * CELL}px`;
  field.style.height = `${rows * CELL}px`;
  paper.append(field);
  if (trying) tryPicks = allowedPicks(tree, tryPicks, tryPoints);

  const spot = el("div", "ce-spot");
  spot.hidden = true;
  spot.append(icon("plus", 18));
  field.append(spot);

  const lines = document.createElementNS(SVG, "svg");
  lines.setAttribute("class", "ce-lines");
  lines.setAttribute("width", String(columns * CELL));
  lines.setAttribute("height", String(rows * CELL));
  field.append(lines);
  const drawn: Array<{ from: string; to: string; parts: SVGLineElement[] }> = [];
  for (const { from, to } of linesOf(tree)) {
    const lit = trying && isFull(tryPicks, from), a = middle(from), b = middle(to);
    const line = drawLine(lines, a, b, trying ? (lit && tryPicks[to.id] ? "is-gone" : lit ? "is-lit" : "") : from.id === picked || to.id === picked ? "is-picked" : "");
    const parts = [line];
    if (!trying) {
      const wide = drawLine(lines, a, b, "is-wide"), said = document.createElementNS(SVG, "title");
      said.textContent = "Click to take this line away";
      wide.append(said);
      wide.addEventListener("click", () => { unjoinTalents(tree, from.id, to.id); change(); });
      parts.push(wide);
    }
    drawn.push({ from: from.id, to: to.id, parts });
  }

  tree.gates.forEach((gate, i) => field.append(drawGate(gate, i, rows)));
  for (const node of tree.nodes) field.append(drawNode(node, lines, drawn));

  if (!trying) {
    field.addEventListener("pointermove", (event) => {
      if (document.body.classList.contains("ce-dragging")) return;
      const place = event.target === field || event.target === lines ? placeAt(event) : null;
      mark(place && !nodeAt(place) ? place : null);
    });
    field.addEventListener("pointerleave", () => { if (!document.body.classList.contains("ce-dragging")) mark(null); });
    field.addEventListener("click", (event) => {
      if (event.target !== field && event.target !== lines) return;
      const place = placeAt(event);
      if (place && !nodeAt(place)) put("passive", place);
    });
  }
  return paper;
}

function drawGate(gate: { row: number; points: number }, i: number, rows: number): HTMLElement {
  const { tree } = form, path = `talents.gates.${i}`;
  const bar = el("div", `ce-gate${form.errors[`${path}.row`] || form.errors[`${path}.points`] ? " is-wrong" : ""}`), pill = el("div", "ce-gate-pill");
  bar.style.top = `${(Number(gate.row) - 1) * CELL}px`;
  if (trying) {
    const left = gateLeft(tree, tryPicks, gate);
    bar.classList.toggle("is-open", left === 0);
    if (left) pill.append(el("span", "", `${left} more`));
    if (left) bar.append(pill);
    return bar;
  }
  const points = el("input", "");
  points.type = "number";
  points.min = "1";
  points.value = String(gate.points);
  points.setAttribute("aria-label", "Points spent above the gate");
  points.addEventListener("input", () => { gate.points = Number(points.value); form.touched(`${path}.points`); });
  points.addEventListener("pointerdown", (event) => event.stopPropagation());
  const kept = el("span", "ce-gate-field");
  kept.dataset.field = `${path}.points`;
  kept.append(points);
  const gone = iconButton("close", "Remove this gate", () => { tree.gates.splice(tree.gates.indexOf(gate), 1); change(); }, { size: 12 });
  gone.addEventListener("pointerdown", (event) => event.stopPropagation());
  pill.append(kept, el("span", "", "points"), gone);
  bar.append(el("div", "ce-gate-grip"), pill);
  bar.title = "Drag it up or down";
  let row = Number(gate.row);
  bar.addEventListener("pointerdown", (down) => follow(down, {
    move(event) {
      const near = Math.min(rows, Math.max(2, Math.round(at(event).y / CELL) + 1));
      if (!tree.gates.some((g) => g !== gate && Number(g.row) === near)) row = near;
      bar.classList.add("is-dragged");
      bar.style.top = `${(row - 1) * CELL}px`;
    },
    drop() {
      gate.row = row;
      tree.gates.sort((a, b) => Number(a.row) - Number(b.row));
      change();
    },
    end() {
      bar.classList.remove("is-dragged");
      bar.style.top = `${(Number(gate.row) - 1) * CELL}px`;
    },
  }));
  return bar;
}

function drawNode(node: Talent, lines: SVGElement, drawn: Array<{ from: string; to: string; parts: SVGLineElement[] }>): HTMLElement {
  const { tree, errors } = form, shape = shapeOf(node), index = tree.nodes.indexOf(node), is = middle(node);
  const box = el("div", `ce-node is-${shape}`);
  box.dataset.talent = node.id;
  box.style.left = `${is.x}px`;
  box.style.top = `${is.y}px`;
  const face = el("button", "ce-node-face");
  face.type = "button";
  face.dataset.keep = `talent:${node.id}`;
  const names = node.options.map((o) => o.name || "No name").join(" or ");
  face.setAttribute("aria-label", `${names}, row ${node.row}, column ${node.column}`);
  face.append(...node.options.map((o, i) => {
    const half = el("span", "ce-node-half");
    half.append(picture(urlOf(o)));
    half.dataset.side = String(i);
    return half;
  }));
  box.append(face);

  if (trying) {
    const [rank, option] = tryPicks[node.id] ?? [0, -1], open = isOpen(tree, tryPicks, node);
    box.classList.toggle("is-taken", rank > 0);
    box.classList.toggle("is-open", open && rank < node.ranks && spent(tryPicks) < tryPoints);
    box.classList.toggle("is-closed", !rank && !open);
    node.options.forEach((_o, i) => face.children[i].classList.toggle("is-other", rank > 0 && option !== i));
    if (node.ranks > 1) box.append(el("span", "ce-rank", `${rank}/${node.ranks}`));
    const said = Math.max(1, rank);
    face.title = node.options.map((o) => `${o.name}\n${wordsAt(o.text, said)}`).join("\n\n");
    const spend = (event: MouseEvent, next: TalentPicks) => { event.preventDefault(); tryPicks = next; form.redraw(); };
    face.addEventListener("click", (event) => {
      const half = (event.target as Element).closest<HTMLElement>(".ce-node-half");
      spend(event, withPoint(tree, tryPicks, node.id, Number(half?.dataset.side ?? 0), tryPoints));
    });
    face.addEventListener("contextmenu", (event) => spend(event, withoutPoint(tree, tryPicks, node.id)));
    return box;
  }

  if (node.ranks > 1) box.append(el("span", "ce-rank", String(node.ranks)));
  if (Object.keys(errors).some((path) => path.startsWith(`talents.nodes.${index}.`))) box.classList.add("is-wrong");
  const open = (i: number) => { picked = node.id; side = i; form.redraw(); };
  face.addEventListener("click", (event) => { if (event.detail === 0) open(0); });
  face.addEventListener("pointerdown", (down) => {
    const half = Number((down.target as Element).closest<HTMLElement>(".ce-node-half")?.dataset.side ?? 0);
    face.focus({ preventScroll: true });
    follow(down, {
      move(event) {
        const x = is.x + event.clientX - down.clientX, y = is.y + event.clientY - down.clientY;
        box.classList.add("is-dragged");
        box.style.left = `${x}px`;
        box.style.top = `${y}px`;
        for (const line of drawn) {
          if (line.from !== node.id && line.to !== node.id) continue;
          const other = middle(tree.nodes.find((n) => n.id === (line.from === node.id ? line.to : line.from))!);
          for (const part of line.parts) moveLine(part, { x, y }, other);
        }
        const place = placeAt(event), there = nodeAt(place);
        mark(place, there && there !== node ? "is-swap" : "");
      },
      drop(event) {
        const place = placeAt(event), there = nodeAt(place);
        picked = node.id;
        side = half;
        if (!place || there === node) return form.redraw();
        const was = { row: node.row, column: node.column };
        if (there) Object.assign(there, was);
        moveTo(tree, node, place.row, place.column);
        change();
      },
      end() {
        box.classList.remove("is-dragged");
        box.style.left = `${is.x}px`;
        box.style.top = `${is.y}px`;
        mark(null);
      },
      click: () => open(half),
    });
  });

  // the knob a line is pulled from
  const knob = el("span", "ce-knob");
  knob.title = "Pull a line to another talent, or to an empty place for a new one";
  let pulled: SVGLineElement | null = null;
  const target = (event: PointerEvent) => {
    const place = placeAt(event), there = nodeAt(place);
    return { place, there, fits: !!place && place.row !== node.row && there !== node };
  };
  knob.addEventListener("pointerdown", (down) => follow(down, {
    move(event) {
      pulled ??= drawLine(lines, is, is, "is-pulled");
      moveLine(pulled, is, at(event));
      const { place, there, fits } = target(event);
      mark(place, !fits ? "is-taken" : there ? "is-swap" : "");
    },
    drop(event) {
      const { place, there, fits } = target(event);
      if (!fits || !place) return;
      if (!there) return put("passive", place, node);
      if (joinTalents(node, there)) change();
    },
    end() { pulled?.remove(); pulled = null; mark(null); },
  }));
  box.append(knob);

  if (node.id === picked) box.classList.add("is-picked");
  return box;
}

/** What can be done to the picked talent as a whole. */
function drawTools(node: Talent): HTMLElement {
  const limits = form.data.talentLimits!, tools = el("div", "ce-node-tools"), ranks = el("span", "ce-node-ranks");
  const less = iconButton("arrowDown", "One rank less", () => { node.ranks = Number(node.ranks) - 1; change(); }, { size: 13 });
  const more = iconButton("arrowUp", "One rank more", () => { node.ranks = Number(node.ranks) + 1; change(); }, { size: 13 });
  less.disabled = node.ranks <= 1;
  more.disabled = node.ranks >= limits.ranks;
  ranks.append(less, el("span", "", node.ranks === 1 ? "1 rank" : `${node.ranks} ranks`), more);
  tools.append(ranks, iconButton("copy", "Duplicate (Ctrl+D)", copyPicked, { size: 14 }), iconButton("trash", "Remove (Delete)", removePicked, { danger: true, size: 14 }));
  return tools;
}

const pickedNode = (): Talent | undefined => form.tree.nodes.find((n) => n.id === picked);

function removePicked(): void {
  if (!pickedNode()) return;
  removeTalent(form.tree, picked!);
  picked = null;
  change();
}
function copyPicked(): void {
  const node = pickedNode(), spot = node && freePlace(form.tree, node, form.data.talentLimits!);
  if (!node || !spot) return;
  const copy: Talent = { ...structuredClone(node), ...spot, id: blankTalent(form.tree, 1, 1).id, needs: [] };
  putTalent(form.tree, copy);
  picked = copy.id;
  change();
}

// The keys of the tree, while it is in view and nothing is being typed.
if (typeof window !== "undefined") window.addEventListener("keydown", (event) => {
  if (!board?.isConnected || document.querySelector("dialog[open]")) return;
  if ((event.target as Element | null)?.closest?.("input:not([type=range]), textarea, select")) return;
  const letter = event.key.toLowerCase(), ctrl = event.ctrlKey || event.metaKey;
  if (trying) return;
  if (ctrl && letter === "z" && !event.shiftKey) step(undone, redone);
  else if (ctrl && (letter === "y" || (letter === "z" && event.shiftKey))) step(redone, undone);
  else if (!pickedNode()) return;
  else if (ctrl && letter === "d") copyPicked();
  else if (ctrl) return;
  else if (event.key === "Delete" || event.key === "Backspace") removePicked();
  else if (event.key === "Escape") { picked = null; form.redraw(); }
  else if (event.key.startsWith("Arrow") && !(event.target as Element | null)?.closest?.("[role=radiogroup], [role=tablist], input")) {
    const node = pickedNode()!, limits = form.data.talentLimits!;
    const row = node.row + (event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0), column = node.column + (event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0);
    if (row >= 1 && row <= limits.rows && column >= 1 && column <= limits.columns && !nodeAt({ row, column })) {
      moveTo(form.tree, node, row, column);
      change();
    }
  } else return;
  event.preventDefault();
});

// --------------------------------------------------- beside the tree

/** The box players read, written in place: the picture, the name and the words. */
function drawBox(node: Talent, o: TalentOption, here: string): { root: HTMLElement; rewrite(change: () => void): void } {
  const limits = form.data.talentLimits!, tip = el("div", "ce-tip");
  const face = el("button", "ce-tip-icon");
  face.type = "button";
  face.append(picture(urlOf(o)));
  tooltip(face, "Pick a picture");
  face.addEventListener("click", () => form.pick("Picture", [{ value: "", label: "The spell's own" }, ...(form.data.icons ?? []).map((i) => ({ value: i.name, label: i.name, image: i.icon }))], (value) => { o.icon = value || null; change(); }, o.icon ?? ""));
  const typed = <T extends HTMLInputElement | HTMLTextAreaElement>(input: T, path: string, label: string, set: (value: string) => void): HTMLElement => {
    const wrap = el("span", "ce-tip-field");
    wrap.dataset.field = path;
    input.setAttribute("aria-label", label);
    input.addEventListener("input", () => { set(input.value); wrap.querySelector(".tl-field-error")?.remove(); form.touched(path); });
    wrap.append(input);
    if (form.errors[path]) wrap.append(form.problem(form.errors[path]));
    return wrap;
  };
  const name = el("input", "ce-tip-name"), words = el("textarea", "ce-tip-text"), ranks = el("div", "ce-tip-ranks");
  name.type = "text";
  name.maxLength = limits.name;
  name.value = o.name;
  words.maxLength = limits.text;
  words.rows = 3;
  words.value = o.text;
  words.placeholder = "Writes itself from the effects below, until you write your own";
  // Each rank as players will read it: only where the ranks differ.
  const read = () => {
    ranks.replaceChildren();
    if (wordsAt(o.text, 1) === wordsAt(o.text, 2)) return;
    for (let rank = 1; rank <= node.ranks; rank++) {
      const line = el("div", "ce-tip-rank");
      line.append(el("b", "", String(rank)), el("span", "", wordsAt(o.text, rank)));
      ranks.append(line);
    }
  };
  tip.append(
    face, typed(name, `${here}.name`, "Name", (value) => { o.name = value; }), el("div", "ce-tip-rule"),
    typed(words, `${here}.text`, "Text", (value) => { o.text = value; read(); }), ranks,
  );
  read();
  return {
    root: tip,
    rewrite(changing) {
      writeText(o, form.data.talentTypes ?? [], changing);
      if (words.value !== o.text) words.value = o.text;
      read();
    },
  };
}

function section(parent: HTMLElement, title: string): HTMLElement {
  const box = el("section", "ce-part");
  box.append(el("h3", "", title));
  parent.append(box);
  return box;
}

/** The spells a talent teaches, as tiles with their levels. */
function drawSpells(parent: HTMLElement, o: TalentOption, here: string): void {
  const box = section(parent, "Teaches"), row = el("div", "ce-spells"), limits = form.data.talentLimits!;
  if (form.errors[`${here}.spells`]) box.append(form.problem(form.errors[`${here}.spells`]));
  o.spells.forEach((entry, k) => {
    const path = `${here}.spells.${k}`, wrong = form.errors[path] ?? form.errors[`${path}.level`], tile = el("div", `ce-spell${wrong ? " is-wrong" : ""}`);
    const face = el("button", "ce-spell-icon"), level = el("input", ""), said = el("label", "ce-spell-level", "Level ");
    face.type = "button";
    face.append(picture(spellUrl(entry.spell), "wand"));
    tooltip(face, "Teach another spell in its place");
    face.addEventListener("click", () => pickSpell("Which spell does it teach?", (spell) => { entry.spell = spell; change(); }, entry.spell));
    level.type = "number";
    level.min = "1";
    level.max = String(form.data.levelMax);
    level.value = String(entry.level);
    level.addEventListener("input", () => { entry.level = Number(level.value); form.touched(path); form.touched(`${path}.level`); });
    said.dataset.field = `${path}.level`;
    said.append(level);
    tile.append(face, el("span", "ce-spell-name", labelOf(entry.spell) || "No spell"), said, iconButton("close", `Do not teach ${labelOf(entry.spell)}`, () => { o.spells.splice(k, 1); change(); }, { size: 12 }));
    row.append(tile);
    if (wrong) row.append(form.problem(wrong));
  });
  const add = button("Teach a spell", () => pickSpell("Which spell does it teach?", (spell) => { teach(o, spell); change(); }), { icon: "plus", small: true });
  add.disabled = o.spells.length >= limits.spells;
  box.append(row, add);
}

/** Every effect a talent can still get, as tiles: each stat by itself, then what changes one spell, then the rest. */
function pickEffect(o: TalentOption, then: (rule: Entry) => void): void {
  const types = freeTypes(form.data.talentTypes ?? [], o.rules), dialog = openDialog("What does it do?");
  const group = (title: string, tiles: Array<{ icon: IconName; name: string; about: string; rule(): Entry; type: EffectTypeRule }>) => {
    if (!tiles.length) return;
    dialog.body.append(el("h3", "ce-effects-title", title));
    const grid = el("div", "ce-effects");
    for (const one of tiles) {
      const tile = el("button", "ce-effect");
      tile.type = "button";
      tile.append(icon(one.icon, 20), el("b", "", one.name));
      if (one.about) tile.append(el("span", "", one.about));
      tile.addEventListener("click", () => {
        dialog.close();
        const rule = one.rule();
        if (one.type.repeatable === "spell") pickSpell(`${one.name}: which spell?`, (spell) => then({ ...rule, spell }));
        else then(rule);
      });
      grid.append(tile);
    }
    dialog.body.append(grid);
  };
  const plain = (type: EffectTypeRule) => ({ icon: TYPE_ICONS[type.type] ?? "sparkle" as IconName, name: type.label, about: type.summary, rule: () => blankEntry(type, o.rules), type });
  const stat = types.find((t) => t.repeatable === "stat"), choices = stat?.fields.find((f) => f.key === "stat");
  if (stat && choices) {
    group("Changes a stat", openOptions(stat, choices, o.rules).map((c) => ({
      icon: STAT_ICONS[c.value] ?? "pulse", name: shapeEntry(c.label), about: "", type: stat,
      // (of these two, less is better)
      rule: () => { const made = blankEntry(stat, o.rules); return { ...made, stat: c.value, value: Number(made.value) * (c.value === "damage_taken" || c.value === "cast_time" ? -1 : 1) }; },
    })));
  }
  group("Changes one spell", types.filter((t) => t.repeatable === "spell").map(plain));
  group("Always on", types.filter((t) => t !== stat && t.repeatable !== "spell").map(plain));
}

/** The effects, a card each: a picture of what it is about, and its strength on a slider. */
function drawRules(parent: HTMLElement, node: Talent, o: TalentOption, here: string, rewrite: (change: () => void) => void): void {
  const box = section(parent, "Does"), types = form.data.talentTypes ?? [], limits = form.data.talentLimits!, path = `${here}.rules`;
  const rules: RuleForm = {
    entries: o.rules, types, max: limits.rules, path, words: TALENT_WORDS, none: { title: "", text: "" }, particles: form.particles, spells: form.spells, errors: form.errors,
    field: (field, target, where, onChange) => form.field(field, target, where, onChange), changed: change,
  };
  if (form.errors[path]) box.append(form.problem(form.errors[path]));
  o.rules.forEach((rule, i) => {
    const type = typeRule(types, rule.type), others = o.rules.filter((_, j) => j !== i), one = `${path}.${i}`;
    const tile = el("div", "ce-rule"), head = el("div", "ce-rule-head"), face = el("span", "ce-rule-icon");
    face.append(rule.spell && spellUrl(rule.spell) ? picture(spellUrl(rule.spell)) : icon(iconOfRule(rule), 18));
    head.append(face, el("b", "", type ? entryName(types, { ...rule, spell: labelOf(rule.spell) }) : `${rule.type} (unknown)`), iconButton("close", "Remove this effect", () => { rewrite(() => o.rules.splice(i, 1)); change(); }, { size: 13 }));
    tile.append(head);
    if (form.errors[`${one}.type`]) tile.append(form.problem(form.errors[`${one}.type`]));
    const small = el("div", "ce-rule-fields");
    for (const field of type ? usedFields(type, rule) : []) {
      if (field.key !== "value" || field.kind) {
        small.append(form.field(ruleField(rules, type!, field, others), rule, `${one}.${field.key}`, () => rewrite(() => fillShown(type!, rule))));
        continue;
      }
      tile.append(slider(rule, field, `${one}.value`, node, rewrite));
    }
    if (small.childElementCount) tile.append(small);
    box.append(tile);
  });
  const add = button("Add an effect", () => pickEffect(o, (rule) => {
    rewrite(() => {
      o.rules.push(rule);
      if (/^New (talent|choice)$/.test(o.name)) o.name = entryName(types, { ...rule, spell: labelOf(rule.spell) }).replace(/^.*\((.+?)( \(points\))?\)$/, rule.stat ? "$1" : "$&").slice(0, limits.name);
    });
    change();
  }), { icon: "plus", small: true });
  add.disabled = o.rules.length >= limits.rules || freeTypes(types, o.rules).length === 0;
  box.append(add);
}

/** A number as a slider with the number beside it, and what the last rank makes of it. */
function slider(rule: Entry, field: { label: string; min?: number; max?: number; decimals?: number; initial?: unknown }, path: string, node: Talent, rewrite: (change: () => void) => void): HTMLElement {
  const row = el("div", "ce-slide"), range = el("input", ""), number = el("input", "ce-slide-number"), total = el("span", "ce-slide-total");
  const step = field.decimals === 0 ? 1 : 0.5, percent = field.label.includes("%");
  const reach = () => Math.min(field.max ?? 100, Math.max(20, (Number(field.initial) || 1) * 5, Math.ceil(Math.abs(Number(rule.value) || 0) * 1.5)));
  range.type = "range";
  range.min = String((field.min ?? 0) < 0 ? -reach() : Math.max(field.min ?? 0, step));
  range.max = String(reach());
  range.step = String(step);
  number.type = "number";
  number.step = String(step);
  const paint = (from?: HTMLInputElement) => {
    if (from !== range) range.value = String(rule.value);
    if (from !== number) number.value = String(rule.value);
    total.textContent = `${percent ? "%" : ""}${node.ranks > 1 ? ` a rank, ${Number((Number(rule.value) * node.ranks).toFixed(1))}${percent ? "%" : ""} in all` : ""}`.trim();
  };
  for (const input of [range, number]) {
    input.setAttribute("aria-label", field.label);
    input.addEventListener("input", () => {
      rewrite(() => { rule.value = Number(input.value); });
      paint(input);
      row.querySelector(".tl-field-error")?.remove();
      form.touched(path);
    });
  }
  row.dataset.field = path;
  row.append(range, number, total);
  if (form.errors[path]) row.append(form.problem(form.errors[path]));
  paint();
  return row;
}

function drawPicked(aside: HTMLElement): void {
  const box = el("section", "tl-card ce-picked"), node = pickedNode(), { tree, data } = form;
  aside.append(box);
  if (!node) {
    const says = tree.nodes.length
      ? ["Drag a talent to move it.", "Pull the knob under it to another talent to join them.", "Pull the knob to an empty place for a new one.", "Click a line to take it away.", "Drag a gate up or down.", "Delete removes the picked talent. Ctrl+Z undoes."]
      : ["Drag a shape onto the page, or click where the first talent goes."];
    const list = el("ul", "ce-hints");
    list.append(...says.map((line) => el("li", "", line)));
    box.append(el("h3", "", "How it works"), list);
    return;
  }
  if (side >= node.options.length) side = 0;
  const here = `talents.nodes.${tree.nodes.indexOf(node)}`, o = node.options[side];
  for (const name of ["row", "column", "ranks", "needs", "options"]) if (form.errors[`${here}.${name}`]) box.append(form.problem(form.errors[`${here}.${name}`]));
  const sides = el("div", "ce-sides");
  node.options.forEach((one, i) => {
    const pick = el("button", `ce-side${i === side ? " is-picked" : ""}${Object.keys(form.errors).some((path) => path.startsWith(`${here}.options.${i}.`)) ? " is-wrong" : ""}`);
    pick.type = "button";
    pick.setAttribute("aria-pressed", String(i === side));
    pick.append(picture(urlOf(one)), el("span", "", one.name || "No name"));
    pick.addEventListener("click", () => { side = i; form.redraw(); });
    sides.append(pick);
  });
  if (node.options.length < data.talentLimits!.options) {
    sides.append(button("Or…", () => { node.options.push(blankOption("New choice")); side = node.options.length - 1; change(); }, { icon: "plus", small: true, kind: "quiet" }));
    tooltip(sides.lastElementChild as HTMLElement, "Make it a pick between two");
  } else sides.append(iconButton("trash", `Remove ${o.name || "this choice"}`, () => { node.options.splice(side, 1); side = 0; change(); }, { danger: true, size: 14 }));
  const tip = drawBox(node, o, `${here}.options.${side}`);
  box.append(drawTools(node), sides, tip.root);
  drawRules(box, node, o, `${here}.options.${side}`, tip.rewrite);
  drawSpells(box, o, `${here}.options.${side}`);
}

/** Playing with the tree: how many points there are, on a slider. */
function drawTrying(aside: HTMLElement): void {
  const { tree } = form, box = el("section", "tl-card ce-picked"), all = tree.nodes.reduce((sum, n) => sum + (Number(n.ranks) || 0), 0);
  const range = el("input", ""), said = el("div", "ce-try-points");
  tryPoints = Math.min(tryPoints, Math.max(1, all));
  said.textContent = `${Math.max(0, tryPoints - spent(tryPicks))} of ${tryPoints} points left`;
  range.type = "range";
  range.min = "1";
  range.max = String(Math.max(1, all));
  range.value = String(tryPoints);
  range.dataset.keep = "try-points";
  range.setAttribute("aria-label", "Points to spend");
  range.addEventListener("input", () => { tryPoints = Number(range.value); said.textContent = `${Math.max(0, tryPoints - spent(tryPicks))} of ${tryPoints} points left`; });
  range.addEventListener("change", () => form.redraw());
  box.append(el("h3", "", "As a player"), el("p", "ce-try-lead", "Click spends a point, right click takes one back. Nothing here is saved."), said, range, button("Take all back", () => { tryPicks = {}; form.redraw(); }, { icon: "undo", small: true }));
  for (const node of tree.nodes) {
    const has = tryPicks[node.id], o = has && node.options[has[1]];
    if (!o) continue;
    const line = el("div", "ce-try-line"), words = el("span", "");
    words.append(el("b", "", o.name), el("span", "", wordsAt(o.text, has[0])));
    line.append(picture(urlOf(o)), words);
    box.append(line);
  }
  aside.append(box);
}

/** The whole tab: the tree in `main`, what is picked in `aside`. */
export function renderTalents(main: HTMLElement, aside: HTMLElement, given: TalentForm): void {
  form = given;
  remember();
  const { tree } = form;
  // after a refused save: the first talent with a problem
  const wrong = Object.keys(form.errors).map((path) => /^talents\.nodes\.(\d+)(?:\.options\.(\d+))?/.exec(path)).find(Boolean);
  if (wrong) {
    const index = tree.nodes.findIndex((n) => n.id === picked);
    if (index < 0 || !Object.keys(form.errors).some((path) => path.startsWith(`talents.nodes.${index}.`))) {
      picked = tree.nodes[Number(wrong[1])]?.id ?? picked;
      side = Number(wrong[2] ?? 0);
    }
    trying = false;
  }
  const bar = el("div", "ce-bar"), undo = iconButton("undo", "Undo (Ctrl+Z)", () => step(undone, redone)), redo = iconButton("redo", "Redo (Ctrl+Y)", () => step(redone, undone));
  undo.disabled = !undone.length;
  redo.disabled = !redone.length;
  if (!trying) bar.append(palette());
  const end = el("div", "ce-bar-end");
  if (!trying) end.append(undo, redo);
  end.append(segments([["edit", "Edit"], ["try", "Try it"]], trying ? "try" : "edit", (value) => { trying = value === "try"; form.redraw(); }, "What a click does"));
  bar.append(end);
  if (form.errors["talents.gates"] || form.errors.talents) main.append(form.problem(form.errors["talents.gates"] ?? form.errors.talents));
  main.append(bar, drawBoard());
  if (trying) drawTrying(aside);
  else drawPicked(aside);
}


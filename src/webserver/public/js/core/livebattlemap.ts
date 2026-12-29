import type { Side } from "./battlestate.js";
import { calling, shownName, type ScoreRow } from "./battlescore.js";
import { glide, kept, nearest, onScreen, wholeMap, wholeScale, zoomed, type Lens, type Point, type Size } from "./livebattlelens.js";
import type { WatchedBattle } from "./livebattlebridge.js";
import { el, iconButton } from "./toolkit.js";
import { ICONS, type IconName } from "./toolicons.js";

/** The map of the live battle: the whole battleground, its places and every player as a dot that moves. Turn the wheel to go closer, drag to move it, press a dot to follow that player. */

/** A new look comes about this often. */
const LOOK_MS = 1000;
const DOT = 5, PLACE = 12, REACH = 11, DRAG = 4;
/** From how close on every player's name is written (px of the screen to a px of the world). */
const NAMES_FROM = 0.3;
const DARK = "#0b1120", LIGHT = "#f8fafc", NOBODY = "#94a3b8";
const KINDS: Record<string, [icon: IconName, name: string]> = {
  camp: ["shield", "Camp"], graveyard: ["headstone", "Graveyard"], tower: ["flame", "Tower"], supply: ["box", "Supplies"], captain: ["sword", "Captain"], commander: ["target", "Commander"],
};
const clock = (ms: number): string => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

interface Dot { name: string; side: Side; health: number; dead: boolean; from: Point; to: Point; now: Point; at: Point }
interface PlaceMark { at: Point; lines: string[] }

export class LiveBattleMap {
  readonly root = el("div", "lb-map");
  private canvas = el("canvas");
  private tip = el("div", "lb-tip");
  private g = this.canvas.getContext("2d")!;
  private image: HTMLImageElement | null = null;
  private imageOf = "";
  private battle: WatchedBattle | null = null;
  private rows = new Map<string, ScoreRow>();
  private dots = new Map<string, Dot>();
  private places: PlaceMark[] = [];
  private lookedAt = 0;
  private lens: Lens | null = null;
  private pointer: Point | null = null;
  private held: { at: Point; lens: Lens; moved: boolean } | null = null;
  private drawing = false;
  picked: string | null = null;
  /** The map goes along with the picked player, until it is dragged. */
  private following = false;

  constructor(private onPick: (name: string | null) => void) {
    const tools = el("div", "lb-map-tools");
    tools.append(iconButton("plus", "Closer", () => this.closer(1.6)), iconButton("minus", "Farther", () => this.closer(1 / 1.6)), iconButton("map", "The whole map", () => { this.following = false; this.lens = null; }));
    this.tip.hidden = true;
    this.root.append(this.canvas, tools, this.tip);
    const { canvas } = this;
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (this.lens && this.size) this.lens = zoomed(this.lens, this.box, this.size, this.spot(e), Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !this.lens) return;
      canvas.setPointerCapture(e.pointerId);
      this.held = { at: this.spot(e), lens: this.lens, moved: false };
    });
    canvas.addEventListener("pointermove", (e) => {
      const at = (this.pointer = this.spot(e)), { held, size } = this;
      if (!held || !size) return;
      if (!held.moved && Math.hypot(at.x - held.at.x, at.y - held.at.y) < DRAG) return;
      held.moved = true;
      this.following = false;
      this.lens = kept({ x: held.lens.x - (at.x - held.at.x) / held.lens.scale, y: held.lens.y - (at.y - held.at.y) / held.lens.scale, scale: held.lens.scale }, this.box, size);
    });
    canvas.addEventListener("pointerup", (e) => {
      const pressed = this.held && !this.held.moved;
      this.held = null;
      if (pressed) this.onPick(nearest([...this.dots.values()], this.spot(e), REACH)?.name ?? null);
    });
    canvas.addEventListener("pointercancel", () => { this.held = null; });
    canvas.addEventListener("pointerleave", () => { this.pointer = null; });
  }

  private get size(): Size | null { return this.battle?.map ?? null; }
  private get box(): Size { return { width: this.root.clientWidth, height: this.root.clientHeight }; }
  private spot(e: MouseEvent): Point {
    const { left, top } = this.canvas.getBoundingClientRect();
    return { x: e.clientX - left, y: e.clientY - top };
  }
  private closer(factor: number): void {
    const { box, size } = this;
    if (this.lens && size) this.lens = zoomed(this.lens, box, size, { x: box.width / 2, y: box.height / 2 }, factor);
  }

  /** Marks a player, and brings the map to them. */
  pick(name: string | null, go = false): void {
    this.picked = name;
    this.following = go && name !== null;
    const { size } = this;
    if (this.following && this.lens && size) this.lens = { ...this.lens, scale: Math.max(this.lens.scale, wholeScale(this.box, size) * 3) };
  }

  /** The battle as it is now. */
  show(battle: WatchedBattle, assetServer: string): void {
    const now = performance.now(), fresh = battle.battle.id !== this.battle?.battle.id, before = this.dots;
    if (fresh) Object.assign(this, { lens: null, following: false, picked: null });
    this.battle = battle;
    this.rows = new Map(battle.score.map((row) => [row.name, row]));
    this.dots = new Map(battle.players.map(({ name, side, health, dead, x, y }) => {
      const held = fresh ? undefined : before.get(name);
      return [name, { name, side, health, dead, from: held?.now ?? { x, y }, to: { x, y }, now: held?.now ?? { x, y }, at: { x: 0, y: 0 } }];
    }));
    this.lookedAt = now;
    const name = battle.map?.name ?? "";
    if (name && name !== this.imageOf) {
      const image = new Image();
      this.imageOf = name;
      this.image = null;
      image.onload = () => { if (this.imageOf === name) this.image = image; };
      // (asked for again with the next look)
      image.onerror = () => { if (this.imageOf === name) this.imageOf = ""; };
      image.src = `${assetServer}/worldmap?name=${encodeURIComponent(name)}&sharp=1`;
    }
    if (!this.drawing) {
      this.drawing = true;
      requestAnimationFrame(this.frame);
    }
  }

  private frame = (now: number): void => {
    if (!this.root.isConnected) {
      this.drawing = false;
      return;
    }
    requestAnimationFrame(this.frame);
    this.draw(now);
  };

  private draw(now: number): void {
    const { g, canvas, box, size, battle, dots } = this, ratio = window.devicePixelRatio || 1;
    if (!box.width || !box.height || !size || !battle) return;
    const wide = Math.round(box.width * ratio), high = Math.round(box.height * ratio);
    if (canvas.width !== wide || canvas.height !== high) [canvas.width, canvas.height] = [wide, high];
    const part = Math.max(0, Math.min(1, (now - this.lookedAt) / LOOK_MS));
    for (const dot of dots.values()) dot.now = glide(dot, part);
    const followed = this.following && this.picked ? dots.get(this.picked) : undefined;
    const lens = (this.lens = kept(followed ? { ...followed.now, scale: this.lens?.scale ?? 0 } : this.lens ?? wholeMap(box, size), box, size));

    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, box.width, box.height);
    const corner = onScreen(lens, box, { x: 0, y: 0 });
    g.imageSmoothingQuality = "high";
    if (this.image) g.drawImage(this.image, corner.x, corner.y, size.width * lens.scale, size.height * lens.scale);
    g.lineJoin = "round";
    g.textAlign = "center";
    g.textBaseline = "middle";

    const { sides, gates } = battle.battle, colorOf = (side: Side | null) => (side === null ? NOBODY : sides[side]?.color ?? NOBODY);
    for (const gate of gates) {
      const at = onScreen(lens, box, gate), half = (gate.width * lens.scale) / 2;
      g.fillStyle = "#f5b83d";
      g.fillRect(at.x - half, at.y - 1.5, half * 2, 3);
    }
    this.drawPlaces(g, lens, box, battle, colorOf, now - this.lookedAt);

    // The dead first, so that nobody who still fights is hidden by them; the picked one last.
    const order = (dot: Dot) => (dot.name === this.picked ? 2 : dot.dead ? 0 : 1);
    for (const dot of [...dots.values()].sort((a, b) => order(a) - order(b))) {
      const at = (dot.at = onScreen(lens, box, dot.now)), picked = dot.name === this.picked;
      g.globalAlpha = dot.dead && !picked ? 0.35 : dot.dead ? 0.6 : 1;
      g.beginPath();
      g.arc(at.x, at.y, picked ? DOT + 1.5 : DOT, 0, Math.PI * 2);
      g.fillStyle = colorOf(dot.side);
      g.fill();
      g.lineWidth = picked ? 2.5 : 1.5;
      g.strokeStyle = picked ? LIGHT : DARK;
      g.stroke();
      if (picked || (!dot.dead && lens.scale >= NAMES_FROM)) this.words(g, shownName(dot.name), at.x, at.y - DOT - 9, picked ? 12 : 11);
      g.globalAlpha = 1;
    }
    this.showTip(box, sides);
  }

  private drawPlaces(g: CanvasRenderingContext2D, lens: Lens, box: Size, { battle, leaders }: WatchedBattle, colorOf: (side: Side | null) => string, since: number): void {
    this.places = battle.places.map((place) => {
      const leads = place.kind === "captain" || place.kind === "commander", leader = leads ? leaders.find((one) => one.place === place.id) : undefined;
      const at = onScreen(lens, box, leader ?? place), [mark, kind] = KINDS[place.kind] ?? ["pin", place.kind], left = Math.max(0, place.leftMs - since), taken = place.contestedBy !== null;
      g.globalAlpha = place.destroyed ? 0.4 : 1;
      g.beginPath();
      g.arc(at.x, at.y, PLACE, 0, Math.PI * 2);
      g.fillStyle = DARK;
      g.fill();
      g.lineWidth = 3;
      // One that is fought over blinks between who has it and who takes it.
      g.strokeStyle = colorOf(taken && Math.floor(performance.now() / 500) % 2 ? place.contestedBy : place.owner);
      g.stroke();
      g.save();
      g.translate(at.x - 7, at.y - 7);
      g.scale(14 / 24, 14 / 24);
      g.lineWidth = 2.2;
      g.strokeStyle = LIGHT;
      g.lineCap = "round";
      g.stroke(new Path2D(ICONS[mark]));
      g.restore();
      if (taken) this.words(g, clock(left), at.x, at.y + PLACE + 9, 11);
      g.globalAlpha = 1;
      const owner = place.owner === null ? "Held by nobody" : `Held by ${battle.sides[place.owner]!.name}`, taker = place.contestedBy === null ? "" : `${battle.sides[place.contestedBy]!.name} take it in ${clock(left)}`;
      const lines = leads ? [leader?.name || place.name, `${kind} of ${battle.sides[place.owner ?? 0]!.name}`, leader ? `Health ${leader.health}%` : "Slain"] : [place.name, place.kind === "camp" ? `Camp of ${battle.sides[place.owner ?? 0]!.name}` : `${kind}. ${place.destroyed ? "Destroyed" : owner}`, taker];
      return { at, lines: lines.filter(Boolean) };
    });
  }

  private words(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number): void {
    g.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
    g.lineWidth = 3;
    g.strokeStyle = DARK;
    g.strokeText(text, x, y);
    g.fillStyle = LIGHT;
    g.fillText(text, x, y);
  }

  /** What the pointer is over: a player before a place. */
  private showTip(box: Size, sides: WatchedBattle["battle"]["sides"]): void {
    const { pointer, tip } = this, dot = pointer && !this.held?.moved ? nearest([...this.dots.values()], pointer, REACH) : null;
    const place = pointer && !dot && !this.held?.moved ? nearest(this.places, pointer, PLACE + 3) : null, row = dot && this.rows.get(dot.name);
    const lines = dot ? [shownName(dot.name), [row && calling(row), sides[dot.side]?.name].filter(Boolean).join(", "), dot.dead ? "Dead" : `Health ${dot.health}%`] : place?.lines;
    this.canvas.style.cursor = this.held?.moved ? "grabbing" : dot ? "pointer" : "grab";
    tip.hidden = !lines;
    if (!lines) return;
    const said = lines.join("\n");
    if (tip.dataset.said !== said) {
      tip.dataset.said = said;
      tip.replaceChildren(...lines.map((line) => el("div", "", line)));
    }
    const at = (dot ?? place)!.at, left = Math.max(4, Math.min(box.width - tip.offsetWidth - 4, at.x + 14)), above = at.y - tip.offsetHeight - 10;
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(above < 4 ? at.y + 16 : above)}px)`;
  }
}

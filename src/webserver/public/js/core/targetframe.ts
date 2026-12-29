import Cache from "./cache.js";
import { creatures, parseCreatureTarget } from "./creature.js";
import { levelColor } from "./levelcolor.js";
import { drawHead, drawWhole } from "./portrait.js";
import { getFarPartyTarget } from "./partytarget.js";
import { frameEffects, type FrameEffect } from "./frameeffects.js";
import { formatDuration, removeItemTooltip, setupSpellTooltip } from "./tooltip.js";
import { config } from "../web/global.js";

const cache = Cache.getInstance();
const isMobileDevice = window.matchMedia("(hover: none) and (pointer: coarse)").matches;

interface UnitView {
  /** Identifies the unit, so the portrait is only redrawn when it changes. */
  id: string;
  name: string;
  level: string;
  levelColor: string;
  health: number;
  maxHealth: number;
  /** Barrier absorb on top of health; 0 when none. */
  absorb: number;
  /** Mana; null for creatures, which have none. */
  mana: number | null;
  maxMana: number;
  /** Layered animation to take the head from, if the unit has one. */
  anim: any | null;
  /** Single image for static-sprite creatures. */
  image: HTMLImageElement | null;
  /** A corpse: the health bar is empty and says "Dead". */
  dead?: boolean;
  /** The icons shown under the frame (a targeted player's): the buffs, and the debuffs in a row under them. */
  buffs?: FrameEffect[];
  debuffs?: FrameEffect[];
}

/** Same thresholds as the player health bars elsewhere in the HUD. */
function healthClass(pct: number): string {
  if (pct < 0.3) return "red";
  if (pct < 0.5) return "orange";
  if (pct < 0.8) return "yellow";
  return "green";
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

interface EffectCell { el: HTMLElement; img: HTMLImageElement; stacks: HTMLElement; time: HTMLElement; shown: FrameEffect }

/** One frame on screen, bound to its root element by id. */
class UnitFrame {
  private root: HTMLElement | null = null;
  private portrait: HTMLCanvasElement | null = null;
  private portraitCtx: CanvasRenderingContext2D | null = null;
  private el: Record<string, HTMLElement | null> = {};
  /** Last rendered text state, so the DOM is only touched when something changes. */
  private lastKey = "";
  /** Unit whose portrait is on the canvas; retried until its image has loaded. */
  private portraitFor = "";
  /** The icons on screen by effect id, of each row: kept while the effect runs, so a hover tooltip stays put. */
  private readonly cells = { buffs: new Map<string, EffectCell>(), debuffs: new Map<string, EffectCell>() };

  constructor(private readonly rootId: string) {}

  private bind(): boolean {
    if (this.root) return true;
    this.root = document.getElementById(this.rootId);
    if (!this.root) return false;
    const pick = (cls: string) => this.root!.querySelector<HTMLElement>(`.${cls}`);
    this.portrait = this.root.querySelector<HTMLCanvasElement>(".uf-portrait");
    this.portraitCtx = this.portrait?.getContext("2d") ?? null;
    for (const cls of ["uf-name", "uf-level", "uf-health-fill", "uf-health-text", "uf-absorb", "uf-mana-fill", "uf-mana-text", "uf-buffs", "uf-debuffs"]) {
      this.el[cls] = pick(cls);
    }
    return true;
  }

  private drawPortrait(view: UnitView): boolean {
    if (!this.portrait || !this.portraitCtx) return true;
    const ctx = this.portraitCtx;
    const size = this.portrait.width;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;

    if (view.anim) return drawHead(ctx, view.anim, size);
    if (view.image) return drawWhole(ctx, view.image, size);
    // No sprite at all: an empty circle, nothing to wait for.
    return true;
  }

  /** A row of icons under the frame: icon, stacks in the corner, time left underneath. Hover one to see what it is. */
  private renderEffects(kind: "buffs" | "debuffs", effects: FrameEffect[] = []): void {
    const row = this.el[`uf-${kind}`], cells = this.cells[kind];
    if (!row) return;
    const wanted = new Set(effects.map((d) => d.id));
    for (const [id, cell] of cells) {
      if (wanted.has(id)) continue;
      removeItemTooltip(cell.el);
      cell.el.remove();
      cells.delete(id);
    }
    let previous: HTMLElement | null = null;
    for (const effect of effects) {
      const cell = cells.get(effect.id) ?? this.newCell(kind, effect);
      cell.shown = effect;
      if (cell.img.getAttribute("src") !== effect.icon) cell.img.src = effect.icon;
      const stacks = effect.stacks > 1 ? String(effect.stacks) : "";
      if (cell.stacks.textContent !== stacks) cell.stacks.textContent = stacks;
      const time = formatDuration(effect.seconds);
      if (cell.time.textContent !== time) cell.time.textContent = time;
      // In order, soonest to end first, without moving an icon that is already in place.
      const at: ChildNode | null = previous ? previous.nextSibling : row.firstChild;
      if (at !== cell.el) row.insertBefore(cell.el, at);
      previous = cell.el;
    }
  }

  private newCell(kind: "buffs" | "debuffs", shown: FrameEffect): EffectCell {
    const el = document.createElement("div");
    el.className = kind === "debuffs" ? "uf-effect debuff ui" : "uf-effect ui";
    const img = document.createElement("img");
    img.className = "uf-effect-icon ui";
    img.draggable = false;
    img.alt = shown.spell;
    const stacks = document.createElement("span");
    stacks.className = "uf-effect-stacks ui";
    const time = document.createElement("span");
    time.className = "uf-effect-time ui";
    el.append(img, stacks, time);
    const cell = { el, img, stacks, time, shown };
    if (!isMobileDevice) {
      // The same tooltip as the player's own buff bar, read live so the time left keeps counting.
      setupSpellTooltip(el, () => {
        const { spell, effect } = cell.shown;
        return {
          name: spell,
          description: cache.spells?.[spell]?.description,
          isDebuff: kind === "debuffs",
          activeEffect: {
            value: effect?.value,
            interval: effect?.interval,
            stacks: effect?.stacks,
            kind: effect?.kind,
            amount: effect?.amount,
            description: effect?.description,
            remaining: Math.max(0, Math.ceil((Number(effect?.endTime) - Date.now()) / 1000)),
          },
        };
      });
    }
    this.cells[kind].set(shown.id, cell);
    return cell;
  }

  /** Show a unit, or hide the frame with null. Cheap to call every frame. */
  render(view: UnitView | null): void {
    if (!this.bind() || !this.root) return;

    if (!view) {
      if (this.lastKey !== "") {
        this.root.classList.remove("visible");
        this.portraitCtx?.clearRect(0, 0, this.portrait!.width, this.portrait!.height);
        this.lastKey = "";
        this.portraitFor = "";
      }
      this.renderEffects("buffs");
      this.renderEffects("debuffs");
      return;
    }
    this.renderEffects("buffs", view.buffs);
    this.renderEffects("debuffs", view.debuffs);

    // A unit whose equipment changes (a new helmet) gets a fresh portrait.
    const portraitId = `${view.id}|${view.anim?.layers?.armor_helmet?.spriteSheet?.name ?? ""}`;
    if (this.portraitFor !== portraitId && this.drawPortrait(view)) this.portraitFor = portraitId;

    const key = `${view.id}|${view.name}|${view.level}|${view.levelColor}|${view.health}|${view.maxHealth}|${view.absorb}|${view.mana}|${view.maxMana}|${view.dead ? 1 : 0}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const { el } = this;
    if (el["uf-name"]) el["uf-name"].textContent = view.name;
    if (el["uf-level"]) {
      el["uf-level"].textContent = view.level;
      el["uf-level"].style.color = view.levelColor;
    }

    const pct = !view.dead && view.maxHealth > 0 ? clamp01(view.health / view.maxHealth) : 0;
    const fill = el["uf-health-fill"];
    if (fill) {
      fill.style.setProperty("--health-scale", String(pct));
      fill.className = `uf-health-fill ui ${healthClass(pct)}`;
    }
    el["uf-absorb"]?.style.setProperty("--absorb-scale", String(view.maxHealth > 0 ? clamp01(view.absorb / view.maxHealth) : 0));
    if (el["uf-health-text"]) el["uf-health-text"].textContent = view.dead ? "Dead" : view.maxHealth > 0 ? `${view.health} / ${view.maxHealth}` : "";

    // Players have mana; creatures do not, and the frame lays out differently.
    const hasMana = view.mana !== null && view.maxMana > 0;
    this.root.classList.toggle("has-mana", hasMana);
    this.root.classList.toggle("is-dead", !!view.dead);
    if (hasMana) {
      el["uf-mana-fill"]?.style.setProperty("--mana-scale", String(clamp01(view.mana! / view.maxMana)));
      if (el["uf-mana-text"]) el["uf-mana-text"].textContent = `${view.mana} / ${view.maxMana}`;
    }
    this.root.classList.add("visible");
  }
}

// ------------------------------------------------------------ data sources

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function creatureView(playerLevel: number): UnitView | null {
  const id = parseCreatureTarget(cache.targetId);
  if (id === null) return null;
  const c = creatures.get(id);
  if (!c) return null;
  const skull = c.rank === "boss" || c.level - playerLevel >= 10;
  const elite = c.rank === "elite" || c.rank === "rare_elite" || c.rank === "boss";
  return {
    id: `c:${c.id}`,
    name: c.name,
    level: skull ? "??" : `${c.level}${elite ? "+" : ""}`,
    levelColor: skull ? "#ff2020" : levelColor(c.level, playerLevel),
    health: c.health,
    maxHealth: c.maxHealth,
    absorb: 0,
    mana: null,
    maxMana: 0,
    anim: c.anim,
    image: c.staticImage,
    dead: c.state === "dead",
  };
}

const MISSING_ICON = () => `${config.ASSET_SERVER_URL}/icon?name=missing_icon`;
const effectIcon = (effect: any): string => effect.icon || cache.spells?.[effect.spell]?.spriteUrl || MISSING_ICON();

function playerView(player: any, withEffects = false): UnitView | null {
  if (!player?.stats) return null;
  const stats = player.stats;
  return {
    ...(withEffects ? { buffs: frameEffects(player.activeEffects, false, Date.now(), effectIcon), debuffs: frameEffects(player.activeEffects, true, Date.now(), effectIcon) } : {}),
    id: `p:${player.id}`,
    name: player.isGuest ? "Guest" : capitalize(String(player.username ?? "")),
    level: String(stats.level ?? ""),
    levelColor: "#ffffff",
    health: Number(stats.health) || 0,
    maxHealth: Number(stats.total_max_health || stats.max_health) || 0,
    absorb: Number(stats.absorbtion) || 0,
    mana: Number(stats.mana) || 0,
    maxMana: Number(stats.total_max_mana || stats.max_mana) || 0,
    anim: player.layeredAnimation ?? null,
    image: null,
  };
}

const targetFrame = new UnitFrame("target-frame");
const selfFrame = new UnitFrame("self-frame");

/** Refresh both frames. Called every frame from the render loop. */
export function updateUnitFrames(self: any): void {
  const playerLevel = Number(self?.stats?.level) || 1;
  const targetedPlayer = Array.from(cache.players as Iterable<any>).find((p: any) => p?.targeted) ?? getFarPartyTarget();
  // A targeted player's buffs and debuffs show under the target frame.
  targetFrame.render(creatureView(playerLevel) ?? playerView(targetedPlayer, true));
  selfFrame.render(playerView(self));
}

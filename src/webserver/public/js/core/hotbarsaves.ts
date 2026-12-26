/** How long the server has to send another hotbar after the spells, before what is left of this one is saved. */
export const LAYOUT_WAIT_MS = 2000;
/** The same while the player's own change of subclass is under way: that layout is certain to come. */
export const CHANGE_WAIT_MS = 20_000;

/**
 * Holds back the save of a hotbar that lost spells. The server keeps one hotbar for each subclass and stores the old one
 * before it sends the new spells, then the new hotbar: a save made between the two would put the old, half emptied one over
 * the new. When no hotbar follows, the spells were unlearned for good and the save is made late.
 */
export class HotbarSaves {
  private timer: unknown = null;
  private changingUntil = -Infinity;

  constructor(
    private readonly save: () => void,
    private readonly clock: { now(): number; after(ms: number, run: () => void): unknown; cancel(timer: unknown): void } =
      { now: () => performance.now(), after: (ms, run) => setTimeout(run, ms), cancel: (timer) => clearTimeout(timer as number) },
  ) {}

  /** The player asked for another subclass; the change takes `castMs`. */
  changing(castMs: number): void {
    this.changingUntil = this.clock.now() + castMs + CHANGE_WAIT_MS;
  }

  /** The new spells took some off the hotbar. */
  spellsLeft(): void {
    if (this.timer !== null) this.clock.cancel(this.timer);
    this.timer = this.clock.after(this.clock.now() < this.changingUntil ? CHANGE_WAIT_MS : LAYOUT_WAIT_MS, () => {
      this.timer = null;
      this.save();
    });
  }

  /** The server sent a hotbar: nothing of the one before it is saved. */
  layoutArrived(): void {
    if (this.timer !== null) this.clock.cancel(this.timer);
    this.timer = null;
    this.changingUntil = -Infinity;
  }

  /** Whether a save asked for now waits for the one held back. */
  get held(): boolean {
    return this.timer !== null;
  }
}

/** What each of `count` slots holds in a saved layout. A spell that is not in the book (`known`) leaves its slot empty. */
export function layoutSlots(layout: any, count: number, known?: (spell: string) => boolean): (string | null)[] {
  return Array.from({ length: count }, (_, i) => {
    const held = layout && typeof layout === "object" ? layout[String(i)] : null;
    const name = typeof held === "string" ? held : held?.name;
    if (typeof name !== "string" || !name) return null;
    return name.startsWith("item:") || !known || known(name) ? name : null;
  });
}

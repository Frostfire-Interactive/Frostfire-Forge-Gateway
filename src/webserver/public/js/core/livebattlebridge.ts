import type { BattleView, Side } from "./battlestate.js";
import { calling, count, many, shownName, sortedBy, sortedScore, type ScoreRow, type SortKey, type Sorting } from "./battlescore.js";
import type { ToolHost, ToolPart } from "./dungeontoolparts.js";
import { LiveBattleMap } from "./livebattlemap.js";
import type { EditorShell } from "./tooleditor.js";
import { button, clock, el, empty, icon, segments, setBusy, tag, thumb, toast, tooltip } from "./toolkit.js";
import { ToolPartBase } from "./toolpart.js";

// The Live battles tab of the Instance Editor (dungeontoolbridge.ts): a battle that runs, seen from above, with its score,
// its table and what was called out, and a way onto its map to watch it from there. Nothing is changed here, and nobody in the
// battle is told (engine src/socket/battlewatch.ts).

/** Everything of a battle, once a second, as the engine tells it (src/socket/battlefield.ts). */
export interface WatchedBattle {
  battle: BattleView; map: { name: string; width: number; height: number } | null; score: ScoreRow[];
  news: Array<{ at: number; text: string; color: string | null }>;
  players: Array<{ name: string; side: Side; x: number; y: number; health: number; dead: boolean }>;
  leaders: Array<{ place: string; name: string; x: number; y: number; health: number }>;
}
interface Running { id: string; name: string; sides: Array<{ name: string; color: string; players: number }> }

/** The list is asked for this often. With it the engine is told which battle is shown: it stops when nothing asks. */
const ASK_MS = 5000;
const PHASES: Record<string, string> = { preparing: "Behind the gates", fighting: "Fighting", over: "Over" };
const HEADS: ReadonlyArray<[key: SortKey, label: string, tip: string]> = [
  ["name", "Player", "Name"], ["kills", "K", "Kills"], ["deaths", "D", "Deaths"], ["assists", "A", "Assists"], ["damage", "Damage", "Damage"], ["healing", "Healing", "Healing"], ["flags", "F", "Flags"],
];
const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
type Page = "all" | "0" | "1" | "news";

export class LivePart extends ToolPartBase<EditorShell> implements ToolPart {
  readonly kind = "live";
  protected readonly listPacket = "LIVE_BATTLE_LIST";
  protected draft: object | null = null;
  private battles: Running[] = [];
  private open: string | null = null;
  /** The battle whose map the player stands on to watch it. */
  private inside: string | null = null;
  private going: HTMLButtonElement | null = null;
  private seen: WatchedBattle | null = null;
  private page: Page = "all";
  private sort: Sorting = { by: "kills", turned: false };
  private map = new LiveBattleMap((name) => this.pick(name, false));
  private view: { root: HTMLElement; head: HTMLElement; body: HTMLElement } | null = null;

  constructor(shell: EditorShell, host: ToolHost) {
    super(shell, host, toast);
    setInterval(() => { if (!shell.standalone) this.askForList(); }, ASK_MS);
  }

  search(): void { this.renderList(); }
  create(): void {}
  save(): void {}
  remove(): void {}
  discard(): void {}
  count(): number { return this.battles.length; }
  unsaved(): string | null { return null; }
  protected onSaveResult(): void {}
  override onMessage(msg: Parameters<ToolPart["onMessage"]>[0]): void {
    // A refusal is the answer to the Spectate button: nothing else is asked here that can be refused.
    if (msg.kind === "result") this.waitFor(false);
    super.onMessage(msg);
  }
  protected onDeleteResult(): void {}

  protected askForList(): void {
    this.shell.send({ type: "request", packet: this.listPacket, data: { watch: this.active ? this.open : null } });
  }

  protected adopt(data: any): void {
    const inside = typeof data?.inside === "string" ? data.inside : null;
    this.battles = Array.isArray(data?.battles) ? data.battles : [];
    if (inside !== this.inside) this.waitFor(false);
    this.inside = inside;
    this.showGoing();
    this.landed();
  }

  /** The battle that is open, as it is now. */
  protected onUpdated(data: any): void {
    if (!data?.battle || data.battle.id !== this.open) return;
    this.seen = data;
    if (!this.active || !this.ready) return;
    this.map.show(data, String(data.assetServer ?? ""));
    this.renderForm();
  }

  private get ended(): boolean { return !this.battles.some((one) => one.id === this.open); }

  // ------------------------------------------------------------------ render

  protected renderList(): void {
    if (!this.ready || !this.active) return;
    const wanted = this.shell.query.toLowerCase();
    this.shell.setList({
      rows: this.battles.filter((one) => one.name.toLowerCase().includes(wanted)).map((one) => ({
        id: one.id, name: one.name, note: `${one.sides[0]!.players} against ${one.sides[1]!.players}`, selected: one.id === this.open, thumb: thumb(null, { fallback: "sword" }), tags: [tag("Live", "good")], onOpen: () => this.watch(one.id),
      })),
      empty: { title: "No battle is running", text: "A battle is listed here as soon as it opens." },
    });
  }

  protected chrome(): void {
    if (!this.active) return;
    const name = this.seen?.battle.name ?? this.battles.find((one) => one.id === this.open)?.name;
    this.shell.setState(null);
    this.shell.setActions({ open: false });
    this.shell.setRecord(this.open && name ? { title: name, note: "Live battle", thumb: thumb(null, { size: "lg", fallback: "sword" }) } : null);
    this.shell.setBanner(this.open && this.seen && this.ended ? { tone: "info", icon: "info", text: "This battle has ended. This is how it stood last." } : null);
  }

  private watch(id: string): void {
    if (id === this.open) return;
    Object.assign(this, { open: id, seen: null, view: null, page: "all" });
    this.pick(null, false);
    this.askForList();
    this.renderList();
    this.renderForm();
  }

  protected renderForm(): void {
    if (!this.active || !this.ready) return;
    this.chrome();
    const { seen } = this;
    if (!seen) {
      this.view = null;
      this.shell.idle(this.open ? "Waiting for the battle." : "Pick a battle from the list on the left to watch it.", null);
      return;
    }
    if (!this.view?.root.isConnected) this.build();
    const { head, body } = this.view!;
    head.replaceChildren(...this.score(seen.battle));
    this.showGoing();
    this.fill(body);
  }

  private build(): void {
    const { main } = this.shell.page(this.pageKey(), { fill: true });
    const root = el("div", "lb"), side = el("section", "lb-side"), head = el("div", "lb-score"), picks = el("div", "lb-picks"), body = el("div", "lb-body");
    const [one, other] = this.seen!.battle.sides;
    picks.append(segments<Page>([["all", "Everyone"], ["0", one!.name], ["1", other!.name], ["news", "News"]], this.page, (page) => { this.page = page; this.fill(body); body.scrollTop = 0; }, "Show"));
    this.going = button("Spectate", () => this.go(), { icon: "eye", kind: "primary", block: true });
    const go = el("div", "lb-go");
    go.append(this.going);
    side.append(head, go, picks, body);
    root.append(this.map.root, side);
    main.append(root);
    // Told by the row that was pressed: the rows are drawn anew every second.
    body.addEventListener("pointerdown", (e) => {
      const target = e.target as HTMLElement, by = target.closest<HTMLElement>("[data-sort]")?.dataset.sort, name = target.closest<HTMLElement>("[data-player]")?.dataset.player;
      if (by) this.sort = sortedBy(this.sort, by as SortKey);
      if (by) this.fill(body);
      else if (name) this.pick(name === this.map.picked ? null : name, true);
    });
    body.addEventListener("keydown", (e) => {
      const name = (e.target as HTMLElement).closest<HTMLElement>("[data-player]")?.dataset.player, by = (e.target as HTMLElement).closest<HTMLElement>("[data-sort]")?.dataset.sort;
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      if (by) { this.sort = sortedBy(this.sort, by as SortKey); this.fill(body); } else if (name) this.pick(name, true);
    });
    this.view = { root, head, body };
    this.map.show(this.seen!, String((this.seen as any).assetServer ?? ""));
  }

  /** Onto the battle's map, beside the picked player if there is one; or back from it. */
  private go(): void {
    if (!this.open || this.going?.classList.contains("is-busy")) return;
    this.waitFor(true);
    this.shell.send({ type: "request", packet: "LIVE_BATTLE_SPECTATE", data: this.inside === this.open ? { battle: null, watch: this.open } : { battle: this.open, beside: this.map.picked } });
  }
  private waitFor(answer: boolean): void { setBusy(this.going, answer); }
  private showGoing(): void {
    const { going } = this, here = this.inside !== null && this.inside === this.open, { picked } = this.map;
    if (!going) return;
    going.querySelector("span")!.textContent = here ? "Stop spectating" : "Spectate";
    going.classList.toggle("tl-btn-primary", !here);
    going.disabled = this.ended && !here;
    tooltip(going, here ? "Go back to where you were" : `Go to the battle ${picked ? `beside ${shownName(picked)} ` : ""}and watch it from there, unseen`);
  }

  private pick(name: string | null, go: boolean): void {
    this.map.pick(name, go);
    this.showGoing();
    const body = this.view?.body;
    if (!body) return;
    this.fill(body);
    if (name && !go) body.querySelector(".is-selected")?.scrollIntoView({ block: "nearest" });
  }

  /** The time, and what each side has left. */
  private score(battle: BattleView): HTMLElement[] {
    const seconds = Math.ceil(battle.leftMs / 1000), time = el("div", "lb-time");
    time.append(el("strong", "", `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`), el("span", "", this.ended ? "Ended" : PHASES[battle.phase] ?? ""));
    return [time, ...battle.sides.map((side) => {
      const row = el("div", "lb-team"), bar = el("span", "lb-bar"), filled = el("span"), name = el("span", "lb-team-name"), dot = el("span", "lb-dot");
      dot.style.background = filled.style.background = side.color;
      filled.style.width = `${Math.max(0, Math.min(100, (side.left / Math.max(1, side.full)) * 100))}%`;
      bar.append(filled);
      name.append(dot, el("span", "", side.name), el("span", "lb-faint", count(side.players, "player", "players")));
      row.append(name, el("span", "lb-left", `${many(side.left)} / ${many(side.full)}`), bar);
      return row;
    })];
  }

  private fill(body: HTMLElement): void {
    const { seen } = this, top = body.scrollTop, focused = (document.activeElement as HTMLElement | null)?.dataset ?? {}, inside = body.contains(document.activeElement);
    if (!seen) return;
    body.replaceChildren(this.page === "news" ? this.news(seen) : this.table(seen));
    body.scrollTop = top;
    if (inside) body.querySelector<HTMLElement>(focused.player ? `[data-player="${CSS.escape(focused.player)}"]` : `[data-sort="${focused.sort}"]`)?.focus({ preventScroll: true });
  }

  private news({ news }: WatchedBattle): HTMLElement {
    const list = el("div", "lb-news");
    if (!news.length) empty(list, "megaphone", "Nothing yet", "What is called out in the battle is listed here.");
    for (const one of news) {
      const row = el("div", "lb-line"), dot = el("span", "lb-dot");
      if (one.color) dot.style.background = one.color;
      row.append(dot, el("span", "", one.text), el("time", "lb-faint", clock(one.at, true)));
      list.append(row);
    }
    return list;
  }

  private table({ score, battle, players }: WatchedBattle): HTMLElement {
    const table = el("table", "tl-table lb-table"), head = el("tr"), rows = el("tbody"), dead = new Set(players.filter((one) => one.dead).map((one) => one.name));
    for (const [key, label, tip] of HEADS) {
      const cell = el("th", key === "name" ? "" : "tl-num"), sort = el("button", "tl-sort", label), here = this.sort.by === key;
      // (numbers begin with the most, names with A)
      if (here) cell.setAttribute("aria-sort", (key === "name") === this.sort.turned ? "descending" : "ascending");
      sort.type = "button";
      sort.dataset.sort = key;
      sort.title = `Sort by ${tip.toLowerCase()}`;
      sort.setAttribute("aria-label", sort.title);
      if (here) sort.append(icon((key === "name") === this.sort.turned ? "arrowDown" : "arrowUp", 12));
      cell.append(sort);
      head.append(cell);
    }
    for (const row of sortedScore(score, this.page === "0" ? 0 : this.page === "1" ? 1 : null, this.sort)) {
      const line = el("tr", [row.name === this.map.picked && "is-selected", (!row.here || dead.has(row.name)) && "is-out"].filter(Boolean).join(" ")), who = el("td"), dot = el("span", "lb-dot"), words = el("span", "lb-who");
      line.tabIndex = 0;
      line.dataset.player = row.name;
      line.title = !row.here ? "Not in the battle now" : "Find on the map";
      dot.style.background = battle.sides[row.side]!.color;
      words.append(el("span", "", shownName(row.name)), el("span", "lb-faint", calling(row)));
      who.append(dot, words);
      line.append(who, ...([row.kills, row.deaths, row.assists].map((n) => el("td", "tl-num", many(n)))), ...[row.damage, row.healing].map((n) => { const cell = el("td", "tl-num", COMPACT.format(n)); cell.title = many(n); return cell; }), el("td", "tl-num", many(row.flags)));
      rows.append(line);
    }
    const top = el("thead");
    top.append(head);
    table.append(top, rows);
    return table;
  }
}

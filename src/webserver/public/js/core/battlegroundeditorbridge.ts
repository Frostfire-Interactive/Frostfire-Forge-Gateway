import type { EditorShell, ListRow, RecordState } from "./tooleditor.js";
import { FieldRenderer, setFieldError, type Field, type Option } from "./toolfields.js";
import { button, card, el, noticeDialog, segments, tag, thumb, toast } from "./toolkit.js";
import { spotLines, spotsOf, type Spot, type ToolHost, type ToolPart } from "./dungeontoolparts.js";
import { ToolPartBase } from "./toolpart.js";

// The Battlegrounds tab of the Instance Editor (dungeontoolbridge.ts): a battleground's sides, rules, rewards, the places on
// its map and the gear its winners get. It is saved whole; the server (systems/battlegroundeditor.ts) checks everything again.

interface Place extends Spot {
  id: string; name: string; kind: string; side: 0 | 1 | null;
  rise?: Spot; start?: Spot[]; gate?: Spot & { width: number }; creature?: number; post?: Spot; guards?: Spot[];
}
interface Side { name: string; color: string; particle: string | null; guard: number | null }
interface Offer { item: string; className: string | null; role: string | null; label: string; quantity?: number }
interface Battleground {
  id: number | null; name: string; map: string; description: string; enabled: boolean; sides: [Side, Side];
  rules: Record<string, number>; rewards: Record<string, number>; places: Place[]; neutralParticle: string | null; gear: Offer[]; consumables: Offer[]; problems?: string[];
}
interface Data {
  battlegrounds: Battleground[]; maps: Array<{ name: string; widthPx: number; heightPx: number }>; creatures: Array<{ id: number; name: string }>;
  particles: string[]; classes: string[]; items: Array<{ name: string; type: string; quality: string }>; kinds: string[];
  rules: Record<string, number>; rewards: Record<string, number>; ruleLimits: Record<string, [number, number]>; rewardLimits: Record<string, [number, number]>;
  nameMax: number; here: { map: string; x: number; y: number } | null;
}

const NEW = "\u0000new";
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const lower = (s: unknown): string => String(s ?? "").toLowerCase();

/** The rules and rewards, in groups: what each is called and counted in. */
const RULES: Array<[title: string, lead: string, fields: Array<[key: string, label: string, unit?: string, hint?: string]>]> = [
  ["Players", "Who can fight here, and how many", [
    ["teamSize", "Players on a side"], ["minPlayers", "Players on a side to start", "", "A battle opens as soon as this many wait for each side."], ["levelMin", "Lowest level"], ["levelMax", "Highest level"],
  ]],
  ["Time", "How long everything takes", [
    ["prepareSeconds", "Behind the gates", "s"], ["battleSeconds", "Longest battle", "s", "Then the side with more reinforcements wins."], ["closeSeconds", "Sent back after", "s"], ["riseSeconds", "The dead rise every", "s"],
    ["flagSeconds", "Using a flag", "s"], ["contestSeconds", "Until a place changes hands", "s"],
  ]],
  ["Reinforcements", "A side without any loses", [
    ["reinforcements", "Each side starts with"], ["deathCost", "Lost for a death"], ["towerCost", "Lost for a tower"], ["captainCost", "Lost for the captain"], ["supplyGain", "Gained by a supply place"], ["supplySeconds", "Gained every", "s"],
  ]],
  ["Leaving", "Players who do not fight", [
    ["idleSeconds", "Taken out when idle for", "s", "0 never does."], ["awaySeconds", "Place kept after a lost connection", "s"], ["leaverSeconds", "Cannot queue after leaving", "s"],
  ]],
];
const REWARDS: Array<[key: string, label: string, unit?: string, hint?: string]> = [
  ["winCoins", "Coins for a victory", "copper"],
  ["winGearPercent", "Chance of gear for a victory", "%", "One piece of the gear below, for their class and role."], ["winConsumablePercent", "Chance of consumables for a victory", "%", "One entry of the consumables below, for their class and role."], ["leastPercent", "Least part of the battle", "%", "Who was in it for less gets nothing."], ["leastSeconds", "Least time in the battle", "s"],
];
const ROLES: Option[] = [["", "Every role"], ["tank", "Tank"], ["healer", "Healer"], ["damage", "Damage"]].map(([value, label]) => ({ value: value!, label: label! }));
const KIND_WORDS: Record<string, [name: string, about: string]> = {
  camp: ["Camp", "Where a side starts, behind its gate. Nobody can take it."], graveyard: ["Graveyard", "The dead of the side that has it rise here."],
  tower: ["Tower", "Its enemy destroys it at its flag. While it stands its creature does too."], supply: ["Supplies", "Gives reinforcements to the side that has it."],
  captain: ["Captain", "A creature of a side whose death costs it reinforcements."], commander: ["Commander", "A creature of a side whose death loses the battle."],
};

export class BattlegroundPart extends ToolPartBase<EditorShell> implements ToolPart {
  readonly kind = "battlegrounds";
  protected readonly listPacket = "BATTLEGROUND_EDITOR_LIST";
  private data: Data = { battlegrounds: [], maps: [], creatures: [], particles: [], classes: [], items: [], kinds: [], rules: {}, rewards: {}, ruleLimits: {}, rewardLimits: {}, nameMax: 48, here: null };
  private original: number | null = null;
  protected draft: Battleground | null = null;
  private dirty = false;
  /** The place and the class whose fields are shown. */
  private placeAt = 0;
  private rewardsOf: Record<"gear" | "consumables", string> = { gear: "", consumables: "" };
  private fields = new FieldRenderer({ rerender: () => this.renderForm() });

  constructor(shell: EditorShell, host: ToolHost) {
    super(shell, host, toast);
  }

  search(): void { this.renderList(); }
  create(): void { void this.newEntry(); }
  remove(): void { void this.deleteEntry(this.find(this.original)); }
  count(): number { return this.data.battlegrounds.length; }
  unsaved(): string | null { return this.dirty && this.draft ? String(this.draft.name || "New battleground") : null; }
  discard(): void { this.close(); }

  private find(id: number | null): Battleground | undefined {
    return id === null ? undefined : this.data.battlegrounds.find((one) => one.id === id);
  }

  protected adopt(data: any, follow = true): void {
    if (!data || typeof data !== "object") return;
    this.data = { ...this.data, ...data };
    this.landed();
    if (!follow || this.original === null || this.dirty || this.pending) return;
    const now = this.find(this.original);
    if (now) this.draft = clone(now);
    else this.close();
  }

  private close(): void {
    this.draft = null;
    this.original = null;
    this.dirty = false;
    this.refused = false;
    this.clearProblems();
  }

  protected onSaveResult(msg: any): void {
    if (!msg.ok) {
      this.adopt(msg.data, false);
      this.refused = true;
      this.fieldErrors = msg.fields && typeof msg.fields === "object" ? msg.fields : {};
      this.showProblems(msg.errors?.length ? msg.errors : ["The server refused the save."]);
      this.host.settled(this.kind, false);
      return;
    }
    this.dirty = false;
    this.refused = false;
    this.clearProblems();
    if (Number.isInteger(msg.id)) this.original = msg.id;
    this.adopt(msg.data);
    toast(`Saved ${msg.name ?? "the battleground"}. Battles that are under way keep what they were opened with.`);
    this.renderForm();
    this.host.settled(this.kind, true);
  }

  protected onDeleteResult(msg: any, asked: string): void {
    this.adopt(msg.data, !!msg.ok);
    if (!msg.ok) void noticeDialog(`${asked} was not deleted`, msg.errors?.length ? msg.errors : ["The server refused to delete it."]);
    else toast(`Deleted ${asked}.`);
    this.renderForm();
  }


  // ------------------------------------------------------------------ render

  protected renderList(): void {
    if (!this.ready || !this.active) return;
    const wanted = lower(this.shell.query), rows: ListRow[] = [];
    if (this.draft && this.original === null) rows.push({ id: NEW, name: this.draft.name || "New battleground", note: "Not saved yet", selected: true, thumb: thumb(null, { fallback: "layers" }), tags: [tag("New", "warning")], onOpen: () => undefined });
    for (const one of this.data.battlegrounds) {
      if (wanted && !lower(one.name).includes(wanted)) continue;
      rows.push({
        id: String(one.id), name: one.name, note: `${one.rules.teamSize} against ${one.rules.teamSize} · ${one.map}`, selected: one.id === this.original, thumb: thumb(null, { fallback: "layers" }),
        tags: one.problems?.length ? [tag("Not ready", "warning")] : one.enabled ? [] : [tag("Off")],
        actions: [{ icon: "trash" as const, label: `Delete ${one.name}`, danger: true, onClick: () => void this.deleteEntry(one) }], onOpen: () => void this.select(one.id!),
      });
    }
    this.shell.setList({ rows, empty: wanted ? { icon: "search", title: "No battlegrounds match that search", text: "Check the spelling, or search for less of the name." } : { title: "There are no battlegrounds", text: "Start one with New battleground." } });
  }

  protected chrome(): void {
    if (!this.active) return;
    const d = this.draft, { shell } = this;
    shell.setBanner(null);
    if (!d) {
      shell.setRecord(null);
      shell.setState(null);
      return shell.setActions({ open: false, busy: this.pending ? "other" : null });
    }
    const saved = this.original !== null;
    shell.setRecord({ title: d.name.trim() || "New battleground", note: "Battleground", thumb: thumb(null, { size: "lg", fallback: "layers" }) });
    const state: RecordState = this.pending?.kind === "save" ? "saving" : this.refused ? "error" : !saved ? "new" : this.dirty ? "unsaved" : "saved";
    shell.setState(state);
    shell.setActions({ open: true, dirty: this.dirty, busy: this.pending ? (this.pending.kind === "save" ? "save" : "delete") : null, canSave: true, canDuplicate: true, canDelete: saved, why: { delete: "It has not been saved, so there is nothing to delete" } });
  }

  protected renderForm(): void {
    if (!this.active) return;
    this.chrome();
    if (!this.ready) return;
    if (!this.draft) {
      const box = this.shell.idle("Pick a battleground from the list on the left, or start a new one.", null);
      box.appendChild(button("New battleground", () => void this.newEntry(), { icon: "plus", kind: "primary" }));
      return;
    }
    const d = this.draft;
    this.shell.setProblems(this.problemLines(), false);
    const { main } = this.shell.page(this.pageKey(), { aside: false });

    const about = this.section(main, "Battleground", "What it is called and where it is fought");
    about.append(
      this.field({ key: "name", label: "Name", type: "text", maxLength: this.data.nameMax }, "name"),
      this.field({ key: "map", label: "Map", type: "select", asText: true, options: () => [{ value: "", label: "Pick a map" }, ...this.data.maps.map((map) => ({ value: map.name, label: map.name }))], hint: "Every battle has a copy of it." }, "map"),
      this.field({ key: "description", label: "Description", type: "textarea", rows: 2, maxLength: 400 }, "description"),
      this.field({ key: "enabled", label: "Players can queue for it", type: "switch" }, "enabled"),
      this.named("neutralParticle", "Particle of a place nobody has", d),
    );
    for (const at of [0, 1] as const) this.sideCard(main, d.sides[at], at);
    for (const [title, lead, fields] of RULES) this.numbers(main, title, lead, fields, d.rules, this.data.ruleLimits, "rules");
    this.placesCard(main, d);
    this.numbers(main, "Rewards", "What a battle earns its players", REWARDS, d.rewards, this.data.rewardLimits, "rewards");
    this.rewardCard(main, d, "gear");
    this.rewardCard(main, d, "consumables");
  }

  private numbers(main: HTMLElement, title: string, lead: string, fields: Array<[string, string, string?, string?]>, target: Record<string, number>, limits: Record<string, [number, number]>, path: string): void {
    const box = this.section(main, title, lead, 3);
    for (const [key, label, unit, hint] of fields) box.append(this.field({ key, label, type: "number", unit: unit || undefined, hint, step: 1, min: limits[key]?.[0], max: limits[key]?.[1] }, `${path}.${key}`, target));
  }

  private sideCard(main: HTMLElement, side: Side, at: 0 | 1): void {
    const box = this.section(main, side.name || `Side ${at + 1}`, at === 0 ? "The first side" : "The second side");
    box.append(
      this.field({ key: "name", label: "Name", type: "text", maxLength: 32 }, `sides.${at}.name`, side),
      this.field({ key: "color", label: "Color", type: "color", settled: true, hint: "Its names, places and score." }, `sides.${at}.color`, side),
      this.named("particle", "Particle of its places", side),
      this.creature("guard", "Guards of its places", side, `sides.${at}.guard`),
    );
  }

  private placesCard(main: HTMLElement, d: Battleground): void {
    this.placeAt = Math.max(0, Math.min(this.placeAt, d.places.length - 1));
    const { body, tools } = card(main, "Places", "Camps, graveyards, towers, supplies, captains and commanders, in pixels of the map");
    tools.append(button("Add place", () => {
      let n = d.places.length + 1;
      while (d.places.some((one) => one.id === `place_${n}`)) n++;
      const at = this.data.here ?? { x: 0, y: 0 };
      d.places.push({ id: `place_${n}`, name: `Place ${n}`, kind: "graveyard", side: null, x: at.x, y: at.y, rise: { x: at.x, y: at.y } });
      this.placeAt = d.places.length - 1;
      this.changed();
    }, { icon: "plus", small: true }));
    const place = d.places[this.placeAt];
    if (!place) return void body.append(el("p", "tl-card-lead", "It has no places yet. Each side needs a camp to start in."));
    const picker = { at: this.placeAt }, grid = el("div", "tl-fields tl-fields-3");
    grid.append(this.fields.renderField({ key: "at", label: "Place", type: "select", options: () => d.places.map((one, value) => ({ value, label: `${one.name} (${KIND_WORDS[one.kind]?.[0] ?? one.kind})` })) }, picker, () => { this.placeAt = Number(picker.at); this.renderForm(); }));
    const flags = place.kind === "graveyard" || place.kind === "tower" || place.kind === "supply", leads = place.kind === "captain" || place.kind === "commander";
    grid.append(
      this.field({ key: "name", label: "Name", type: "text", maxLength: 48 }, "place.name", place),
      this.field({ key: "kind", label: "Kind", type: "select", options: () => this.data.kinds.map((value) => ({ value, label: KIND_WORDS[value]?.[0] ?? value })), rerender: true, hint: KIND_WORDS[place.kind]?.[1] }, "place.kind", place),
    );
    const side = { side: place.side === null ? "" : String(place.side) };
    grid.append(this.fields.renderField({ key: "side", label: "Belongs to", type: "select", asText: true, options: () => [{ value: "", label: "Nobody" }, { value: "0", label: d.sides[0].name }, { value: "1", label: d.sides[1].name }] }, side, () => {
      place.side = side.side === "0" ? 0 : side.side === "1" ? 1 : null;
      this.touched("place.side");
    }));
    this.spot(grid, flags ? "Flag" : "Middle", place, "place");
    if (place.kind === "camp" || place.kind === "graveyard") this.spot(grid, "The dead rise at", (place.rise ??= { x: place.x, y: place.y }), "place.rise");
    if (place.kind === "camp") {
      const gate = (place.gate ??= { x: place.x, y: place.y, width: 64 });
      this.spot(grid, "Gate", gate, "place.gate");
      grid.append(this.field({ key: "width", label: "Gate width", type: "number", min: 16, max: 2000, step: 1, unit: "px" }, "place.gate.width", gate));
      grid.append(this.spots("Players appear at", place, "start"));
    }
    if (leads || place.kind === "tower") {
      grid.append(this.creature("creature", leads ? "Creature" : "Creature while the tower stands", place, "place.creature"));
      if (place.creature !== undefined && place.creature !== null) this.spot(grid, "It stands at", (place.post ??= { x: place.x, y: place.y }), "place.post");
    }
    if (flags) grid.append(this.spots("Guards stand at", place, "guards"));
    body.append(grid, button("Remove this place", () => { d.places.splice(this.placeAt, 1); this.changed(); }, { icon: "trash", small: true }));
  }

  /** The gear, or the consumables, a victory can give. */
  private rewardCard(main: HTMLElement, d: Battleground, list: "gear" | "consumables"): void {
    const gear = list === "gear", { body, tools } = card(main, gear ? "Gear for winners" : "Consumables for winners", "What a victory can give, by class");
    if (!this.data.classes.includes(this.rewardsOf[list])) this.rewardsOf[list] = "";
    const shown = this.rewardsOf[list], items = this.data.items.filter((item) => (item.type === "consumable") !== gear);
    tools.append(button("Add item", () => { d[list].push({ item: "", className: shown || null, role: null, label: gear ? "Gear" : "Consumables", ...(!gear && { quantity: 1 }) }); this.changed(); }, { icon: "plus", small: true }));
    body.append(segments([["", "Every class"], ...this.data.classes.map((name): [string, string] => [name, name])], shown, (value) => { this.rewardsOf[list] = value; this.renderForm(); }, "Class"));
    d[list].forEach((offer, at) => {
      if ((offer.className ?? "") !== shown) return;
      const row = el("div", `tl-fields tl-fields-${gear ? 3 : 4}`);
      row.append(
        this.field({ key: "item", label: "Item", type: "asset", noIcons: true, searchFirst: true, assets: () => items.map((item) => ({ value: item.name, label: item.name, quality: item.quality })) }, `${list}.${at}.item`, offer),
        ...(gear ? [] : [this.field({ key: "quantity", label: "Amount", type: "number", min: 1, max: 100, step: 1 }, `${list}.${at}.quantity`, offer)]),
        this.field({ key: "role", label: "Role", type: "select", asText: true, options: () => ROLES }, `${list}.${at}.role`, offer),
        this.field({ key: "label", label: "Heading", type: "text", maxLength: 48 }, `${list}.${at}.label`, offer),
      );
      body.append(row, button("Remove", () => { d[list].splice(at, 1); this.changed(); }, { icon: "trash", small: true }));
    });
  }

  // ------------------------------------------------------------------ fields

  private section(parent: HTMLElement, title: string, lead = "", columns = 2): HTMLElement {
    const grid = el("div", `tl-fields tl-fields-${columns}`);
    card(parent, title, lead).body.appendChild(grid);
    return grid;
  }

  private field(field: Field, path: string, target: object = this.draft!): HTMLElement {
    const wrap = this.fields.renderField({ ...field, path }, target, () => this.touched(path, wrap), { error: this.fieldErrors[path] });
    return wrap;
  }

  /** A particle by name, or none. */
  private named(key: string, label: string, target: object): HTMLElement {
    const none: Option = { value: "", label: "None" };
    return this.field({ key, label, type: "select", asText: true, options: () => [none, ...this.data.particles.map((value) => ({ value, label: value }))] }, key, target);
  }

  private creature(key: string, label: string, target: any, path: string): HTMLElement {
    const held = { id: target[key] ?? "" };
    return this.fields.renderField({ key: "id", label, type: "asset", noIcons: true, assets: () => this.data.creatures.map((one) => ({ value: one.id, label: one.name })) }, held, () => {
      const id = Number(held.id);
      if (held.id !== "" && held.id !== null && Number.isFinite(id)) target[key] = id;
      else if (key === "guard") target[key] = null;
      else delete target[key];
      this.touched(path);
      this.renderForm();
    });
  }

  private spot(grid: HTMLElement, label: string, target: Spot, path: string): void {
    grid.append(this.field({ key: "x", label: `${label}: X`, type: "number", step: 1, unit: "px", newRow: true }, `${path}.x`, target), this.field({ key: "y", label: `${label}: Y`, type: "number", step: 1, unit: "px" }, `${path}.y`, target));
    const wrap = el("div", "tl-field"), mine = button("My position", () => { Object.assign(target, { x: this.data.here!.x, y: this.data.here!.y }); this.changed(); }, { icon: "pin", small: true, tip: "Where you stood when the list was last asked for" });
    mine.disabled = !this.data.here;
    wrap.append(mine);
    grid.append(wrap);
  }

  private spots(label: string, place: Place, key: "start" | "guards"): HTMLElement {
    const held = { lines: spotLines(place[key]) };
    return this.fields.renderField({ key: "lines", label, type: "textarea", rows: 4, hint: "One spot on each line: x, y." }, held, () => {
      const spots = spotsOf(held.lines);
      if (spots.length) place[key] = spots;
      else delete place[key];
      this.touched(`place.${key}`);
    });
  }

  private changed(): void {
    this.touched("");
    this.renderForm();
  }

  private touched(path: string, wrap?: HTMLElement): void {
    this.dirty = true;
    this.refused = false;
    this.otherProblems = [];
    if (this.fieldErrors[path]) {
      delete this.fieldErrors[path];
      if (wrap) setFieldError(wrap, null);
    }
    this.shell.setProblems(this.problemLines(), false);
    this.chrome();
    if (path === "name") this.renderList();
  }

  // ----------------------------------------------------------------- opening

  private async mayLeave(): Promise<boolean> {
    return !this.dirty || !this.draft || this.shell.discard(String(this.draft.name || "New battleground"));
  }

  private open(draft: Battleground, original: number | null, dirty: boolean): void {
    Object.assign(this, { original, draft, dirty, refused: false, placeAt: 0 });
    this.clearProblems();
    this.opened++;
    this.renderList();
    this.renderForm();
  }

  private async select(id: number): Promise<void> {
    if (id === this.original || !(await this.mayLeave())) return;
    const one = this.find(id);
    if (one) this.open(clone(one), id, false);
  }

  private async newEntry(): Promise<void> {
    if (!(await this.mayLeave())) return;
    this.open({
      id: null, name: "New battleground", map: "", description: "", enabled: false, neutralParticle: null, places: [], gear: [], consumables: [], rules: { ...this.data.rules }, rewards: { ...this.data.rewards },
      sides: [{ name: "Blue", color: "#6eaaff", particle: null, guard: null }, { name: "Red", color: "#ff8a3d", particle: null, guard: null }],
    }, null, true);
    this.shell.focusField("name");
  }

  duplicate(): void {
    if (this.draft) this.open({ ...clone(this.draft), id: null, name: `${this.draft.name} copy`.slice(0, this.data.nameMax), enabled: false }, null, true);
  }

  // ----------------------------------------------------------------- actions

  save(): void {
    if (!this.draft || this.pending) return;
    const { problems: _, ...data } = clone(this.draft);
    this.fieldErrors = {};
    if (!data.name.trim()) this.fieldErrors.name = "Name is required.";
    if (!data.map) this.fieldErrors.map = "Pick a map.";
    if (Object.keys(this.fieldErrors).length) {
      this.refused = true;
      return this.showProblems();
    }
    data.gear = data.gear.filter((offer) => offer.item);
    data.consumables = data.consumables.filter((offer) => offer.item);
    this.beginRequest("save", "BATTLEGROUND_EDITOR_SAVE", { ...data, id: this.original }, data.name);
  }

  private async deleteEntry(one: Battleground | undefined): Promise<void> {
    if (!one || this.pending) return;
    if (!(await this.shell.confirmDelete(one.name, "This cannot be undone.")) || this.pending) return;
    this.beginRequest("delete", "BATTLEGROUND_EDITOR_DELETE", { id: one.id }, one.name);
  }
}

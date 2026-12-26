import {
  blankResource, blankSubclass, knowsLooks, knowsSubclasses, knowsTalents, lookError, RULE_WORDS, spellErrors, styleDraft, styleErrors, TRANSPARENCY_MAX, subclassDraft, subclassErrors, subclassesOf, subclassNote, subclassPacket, subclassTabOf,
  type ClassSpell, type LookStyle, type Resource, type Subclass, type SubclassData,
} from "./classeditorrules.js";
import { particlesField, renderRuleForm } from "./ruleform.js";
import { renderTalents } from "./talenteditor.js";
import { EditorShell, type ListRow, type RecordState } from "./tooleditor.js";
import { FieldRenderer, setFieldError, type AssetOption, type Field } from "./toolfields.js";
import { button, card, count, el, empty, forbid, icon, iconButton, listed, noticeDialog, shown, tag, thumb, titleCount, toast } from "./toolkit.js";

interface NumberRule { label: string; min: number; max: number; hint: string }
interface SpellOption { name: string; icon: string | null; description: string; type: string | null }
interface ClassItem { item: string; quantity: number }
interface ItemOption { name: string; icon: string | null; description: string; quality: string }

interface CharacterClass {
  id: number | null;
  name: string;
  description: string;
  max_health: number | null;
  max_stamina: number | null;
  stat_damage: number | null;
  stat_healing: number | null;
  stat_armor: number | null;
  stat_critical_chance: number | null;
  stat_critical_damage: number | null;
  stat_avoidance: number | null;
  spells: ClassSpell[];
  items: ClassItem[];
  /** Particle names, comma separated. */
  look?: string;
  look_style?: LookStyle;
  /** The subclass its characters have until they activate one. A server from before it sends none. */
  default_subclass?: number | string | null;
}

/** The base stats, in the order the form shows them, and what each is counted in. */
const STAT_KEYS = ["max_health", "max_stamina", "stat_damage", "stat_healing", "stat_armor", "stat_critical_chance", "stat_critical_damage", "stat_avoidance"] as const;
const PERCENT = new Set(["stat_critical_chance", "stat_critical_damage", "stat_avoidance"]);

/** The record split as the other editors split theirs (the spell and item editors): what it is, its numbers, its list. */
const TABS = [
  { id: "general", label: "General" },
  { id: "stats", label: "Stats" },
  { id: "spells", label: "Spells" },
  { id: "items", label: "Starter items" },
  { id: "subclasses", label: "Subclasses" },
];
/** A subclass is opened from inside its class, in the class's place. */
const SUBCLASS_TABS = [
  { id: "general", label: "General" },
  { id: "passive", label: "Passive" },
  { id: "resource", label: "Resource" },
  { id: "spells", label: "Spells" },
  { id: "talents", label: "Talents" },
];

const lower = (s: unknown): string => String(s ?? "").toLowerCase();
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

class ClassEditorBridge {
  private data: {
    classes: CharacterClass[]; spells: SpellOption[]; items: ItemOption[]; numbers: Record<string, NumberRule>;
    nameMax: number; descriptionMax: number; spellsMax: number; levelMax: number; itemsMax: number; quantityMax: number; ready: boolean;
  } & SubclassData = { classes: [], spells: [], items: [], numbers: {}, nameMax: 45, descriptionMax: 500, spellsMax: 50, levelMax: 1000, itemsMax: 50, quantityMax: 9999, ready: true };
  private ready = false;
  /** Id of the class being edited, or null for a new one. */
  private originalId: number | null = null;
  private draft: CharacterClass | null = null;
  /** The subclass of it that is open in its place, or null. The state below is that of whichever is open. */
  private sub: Subclass | null = null;
  private subTab = "general";
  private opened = 0;
  private dirty = false;
  private refused = false;
  private fieldErrors: Record<string, string> = {};
  private otherProblems: string[] = [];
  private pending: { kind: "save" | "delete"; packet: string; name: string; sub: boolean; id: number | null } | null = null;
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;
  private tab = "general";
  /** What follows the fields as they are typed in: the line under each spell's and item's title. */
  private live: Array<() => void> = [];

  private shell = new EditorShell({
    tool: "Class Editor",
    kinds: [
      { id: "classes", label: "classes", noun: "class", plural: "classes", icon: "sword", tabs: TABS },
      { id: "subclasses", label: "subclasses", noun: "subclass", plural: "subclasses", icon: "layers", inside: "classes" },
    ],
    liveSearch: true,
    onTab: (id) => this.switchTab(id),
    onSearch: () => this.renderList(),
    onNew: () => void this.newEntry(),
    onSave: () => this.save(),
    onDuplicate: () => void (this.sub ? this.duplicateSubclass(this.sub) : this.duplicate(this.openRow())),
    onDelete: () => void (this.sub ? this.deleteSubclass(this.sub) : this.deleteEntry(this.openRow())),
  });

  private fields = new FieldRenderer({ rerender: () => this.renderForm() });

  constructor() {
    this.shell.waiting(() => this.askForList());
    this.shell.connect((msg) => this.onMessage(msg));
  }

  private askForList(): void {
    this.shell.send({ type: "request", packet: "CLASS_EDITOR_LIST", data: null });
  }

  private onMessage(msg: any): void {
    if (msg.type === "data") {
      this.adopt(msg.data);
      this.renderList();
      this.renderForm();
    } else if (msg.type === "result") {
      const mine = !!this.pending && (!msg.action || msg.action === this.pending.packet);
      if (!mine) {
        if (msg.data) this.adopt(msg.data);
        if (!msg.ok) this.report(msg.errors?.length ? msg.errors : ["The server refused that."]);
        this.renderList();
        if (this.ready) this.renderForm();
        return;
      }
      const { kind, name, sub, id } = this.pending!;
      this.endRequest();
      if (sub && msg.ok) this.onSubclassResult(msg, kind, name, id);
      else if (kind === "save") this.onSaveResult(msg);
      else this.onDeleteResult(msg, name);
      this.renderList();
    } else if (msg.type === "updated") {
      toast(`${shown(msg.by)} changed a class. The list shows it as it is now.`);
      this.askForList();
    }
  }

  private adopt(data: any, follow = true): void {
    if (!data || typeof data !== "object") return;
    this.data = { ...this.data, ...data };
    if (!Array.isArray(this.data.classes)) this.data.classes = [];
    if (!Array.isArray(this.data.spells)) this.data.spells = [];
    if (!Array.isArray(this.data.items)) this.data.items = [];
    // a class saved before starter items existed has none
    for (const c of this.data.classes) if (!Array.isArray(c.items)) c.items = [];
    this.ready = true;
    this.shell.arrived();
    this.shell.setCount(this.data.classes.length);
    if (!follow || this.originalId === null || this.dirty || this.pending) return;
    const now = this.find(this.originalId);
    if (now) {
      this.draft = clone(now);
      this.followSubclass();
    } else {
      toast(`${this.draft?.name ?? "The class"} was deleted in another editor, so it has been closed here.`);
      this.draft = null;
      this.sub = null;
      this.originalId = null;
      this.refused = false;
      this.clearProblems();
    }
  }

  /** The open subclass as the server has it now. Gone from there, its class is shown again. */
  private followSubclass(): void {
    if (!this.sub) return;
    const held = subclassesOf(this.data, this.originalId).find((s) => s.id === this.sub!.id);
    if (held) this.sub = subclassDraft(held);
    else {
      toast(`${this.sub.name} was deleted in another editor, so it has been closed here.`);
      this.showClass();
    }
  }

  /** Puts the class in view again, at its subclasses, as it was last saved. */
  private showClass(): void {
    this.sub = null;
    this.tab = "subclasses";
    const held = this.find(this.originalId);
    if (held) this.draft = clone(held);
    this.dirty = false;
    this.refused = false;
    this.clearProblems();
    this.opened++;
  }

  private onSaveResult(msg: any): void {
    if (!msg.ok) {
      this.adopt(msg.data, false);
      this.refused = true;
      this.fieldErrors = msg.fields && typeof msg.fields === "object" ? msg.fields : {};
      this.showProblems(msg.errors?.length ? msg.errors : ["The server refused the save."]);
      return;
    }
    this.dirty = false;
    this.refused = false;
    this.clearProblems();
    // a new class is followed by its name: the server gave it its id
    const saved = (msg.data?.classes as CharacterClass[] | undefined)?.find((c) => c.name === msg.name);
    if (saved) this.originalId = saved.id;
    this.adopt(msg.data);
    toast([`Saved ${msg.name ?? "the class"}.`, ...(msg.notes ?? [])].join("\n"));
    this.renderForm();
  }

  /** A subclass was saved or deleted. A refusal is handled as a class's is. */
  private onSubclassResult(msg: any, kind: "save" | "delete", name: string, id: number | null): void {
    const notes: string[] = msg.notes ?? [];
    // what is open may be another record by now
    const here = this.sub?.id === id;
    if (here && kind === "save") {
      this.dirty = false;
      this.refused = false;
      this.clearProblems();
      // a new one is found by its name: the server gave it its id
      const saved = subclassesOf(msg.data ?? {}, this.originalId).find((s) => (id === null ? lower(s.name) === lower(name) : s.id === id));
      if (saved) this.sub = subclassDraft(saved);
      else this.showClass();
    } else if (here) this.showClass();
    this.adopt(msg.data);
    toast([`${kind === "save" ? "Saved" : "Deleted"} ${name}.`, ...notes].join("\n"));
    this.renderForm();
  }

  private onDeleteResult(msg: any, asked: string): void {
    if (!msg.ok) {
      this.adopt(msg.data, false);
      void noticeDialog(`${asked} was not deleted`, [...(msg.errors?.length ? msg.errors : ["The server refused to delete it."]), ...(msg.notes ?? [])]);
      this.renderForm();
      return;
    }
    if (this.draft && msg.name === this.draft.name) {
      this.draft = null;
      this.sub = null;
      this.originalId = null;
      this.dirty = false;
      this.refused = false;
      this.clearProblems();
    }
    this.adopt(msg.data);
    toast([`Deleted ${msg.name ?? asked}.`, ...(msg.notes ?? [])].join("\n"));
    this.renderForm();
  }

  private report(lines: string[]): void {
    if (!this.ready) this.shell.refused(lines, () => this.askForList());
    else if (this.draft) {
      this.otherProblems = lines;
      this.shell.setProblems(this.problemLines());
    } else toast(lines.join("\n"), "error");
  }

  // ------------------------------------------------------------------ rules

  private find(id: number | null): CharacterClass | undefined {
    return id === null ? undefined : this.data.classes.find((c) => c.id === id);
  }

  private spell(name: string): SpellOption | undefined {
    return this.data.spells.find((s) => s.name === name);
  }

  private item(name: string): ItemOption | undefined {
    return this.data.items.find((i) => i.name === name);
  }

  /** The server's checks, run here first. The server runs them again and is the one that counts. */
  private validate(): Record<string, string> {
    const errors: Record<string, string> = {};
    const d = this.draft!;
    const name = String(d.name ?? "").trim();
    if (!name) errors.name = "Name is required.";
    else if (name.length > this.data.nameMax) errors.name = `Name must be ${this.data.nameMax} characters or fewer.`;
    else if (this.data.classes.some((c) => c.id !== this.originalId && lower(c.name) === lower(name))) errors.name = "A class with that name already exists.";
    if (String(d.description ?? "").length > this.data.descriptionMax) errors.description = `Description must be ${this.data.descriptionMax} characters or fewer.`;
    for (const key of STAT_KEYS) {
      const rule = this.data.numbers[key];
      const value = d[key];
      if (!rule) continue;
      if (typeof value !== "number" || !Number.isInteger(value)) errors[key] = `${rule.label} must be a whole number.`;
      else if (value < rule.min || value > rule.max) errors[key] = `${rule.label} must be between ${rule.min} and ${rule.max}.`;
    }
    Object.assign(errors, spellErrors(d.spells, this.data, "class"));
    const look = lookError(d.look, this.data, this.data.classes.find((c) => c.id === d.id)?.look);
    if (look) errors.look = look;
    Object.assign(errors, styleErrors(d.look_style, this.data.nameMax));
    if (d.items.length > this.data.itemsMax) errors.items = `A class starts with ${this.data.itemsMax} items at most.`;
    const held = new Set<string>();
    d.items.forEach((entry, i) => {
      const key = `items.${i}`;
      if (!entry.item) errors[`${key}.item`] = "Pick an item.";
      else if (!this.item(entry.item)) errors[`${key}.item`] = `${entry.item} is not an item (any more).`;
      else if (held.has(lower(entry.item))) errors[`${key}.item`] = `${entry.item} is in the list twice.`;
      if (!Number.isInteger(entry.quantity) || entry.quantity < 1 || entry.quantity > this.data.quantityMax) errors[`${key}.quantity`] = `The quantity must be a whole number from 1 to ${this.data.quantityMax}.`;
      held.add(lower(entry.item));
    });
    return errors;
  }

  private get tabs(): Array<{ id: string; label: string }> {
    if (this.sub) return knowsTalents(this.data) ? SUBCLASS_TABS : SUBCLASS_TABS.filter((tab) => tab.id !== "talents");
    return knowsSubclasses(this.data) ? TABS : TABS.filter((tab) => tab.id !== "subclasses");
  }

  /** The tab in view, of the class or of the subclass open in its place. */
  private get section(): string {
    return this.sub ? this.subTab : this.tab;
  }

  private tabOf(path: string): string {
    if (this.sub) return subclassTabOf(path);
    if (path.startsWith("spells")) return "spells";
    if (path.startsWith("items")) return "items";
    if (path === "default_subclass") return "subclasses";
    return (STAT_KEYS as readonly string[]).includes(path) ? "stats" : "general";
  }

  private problemsByTab(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const path of Object.keys(this.fieldErrors)) counts[this.tabOf(path)] = (counts[this.tabOf(path)] ?? 0) + 1;
    return counts;
  }

  /** Where the marked fields are, or, when none is marked, what the server said that is not about one field. */
  private problemLines(): string[] {
    const fields = Object.keys(this.fieldErrors);
    if (fields.length === 0) return this.otherProblems;
    const tabs = [...new Set(fields.map((f) => this.tabOf(f)))];
    const lines = [`${count(fields.length, "field needs", "fields need")} fixing, on ${listed(tabs.map((t) => this.tabs.find((tab) => tab.id === t)?.label ?? t))}.`];
    if (this.fieldErrors.spells) lines.push(this.fieldErrors.spells);
    if (this.fieldErrors.items) lines.push(this.fieldErrors.items);
    if (this.fieldErrors.passives) lines.push(this.fieldErrors.passives);
    return lines;
  }

  private clearProblems(): void {
    this.fieldErrors = {};
    this.otherProblems = [];
    this.shell.setProblems([]);
  }

  private showProblems(serverErrors: string[] = []): void {
    this.otherProblems = serverErrors;
    const tabs = [...new Set(Object.keys(this.fieldErrors).map((f) => this.tabOf(f)))];
    // show a tab that has a problem, unless the one in view already does
    if (tabs.length && !tabs.includes(this.section)) this.setSection(tabs[0]);
    this.shell.setProblems(this.problemLines());
    this.renderForm();
  }

  private blank(): CharacterClass {
    const first = this.data.spells[0]?.name;
    return {
      id: null, name: "New class", description: "",
      max_health: 100, max_stamina: 100, stat_damage: 0, stat_healing: 0, stat_armor: 0, stat_critical_chance: 10, stat_critical_damage: 10, stat_avoidance: 0,
      spells: first ? [{ spell: first, level: 1 }] : [],
      items: [], look: "", look_style: styleDraft(undefined),
    };
  }

  private openRow(): CharacterClass | null {
    return this.find(this.originalId) ?? this.draft;
  }

  // ---------------------------------------------------------------- in words

  private noteOf(c: CharacterClass): string {
    const spells = c.spells.length === 0 ? "no spells" : count(c.spells.length, "spell");
    const items = c.items.length === 0 ? "" : ` · ${count(c.items.length, "item")}`;
    const under = subclassesOf(this.data, c.id).length;
    return `${c.max_health ?? 0} health · ${c.max_stamina ?? 0} stamina · ${spells}${items}${under ? ` · ${count(under, "subclass", "subclasses")}` : ""}`;
  }

  // ------------------------------------------------------------------ render

  private renderList(): void {
    if (!this.ready) return;
    const wanted = lower(this.shell.query);
    const rows: ListRow[] = [];
    if (this.draft && this.originalId === null) {
      rows.push({
        id: "\u0000new", name: String(this.draft.name || "New class"), note: "Not saved yet", selected: true,
        thumb: thumb(null, { fallback: "sword" }), tags: [tag("New", "warning")], onOpen: () => undefined,
      });
    }
    for (const c of this.data.classes) {
      if (wanted && !lower(c.name).includes(wanted)) continue;
      rows.push({
        id: String(c.id), name: c.name, note: this.noteOf(c), selected: c.id === this.originalId,
        thumb: thumb(null, { fallback: "sword" }),
        tags: [],
        actions: [
          { icon: "copy", label: `Duplicate ${c.name}`, onClick: () => void this.duplicate(c) },
          { icon: "trash" as const, label: `Delete ${c.name}`, danger: true, onClick: () => void this.deleteEntry(c) },
        ],
        onOpen: () => void this.select(c.id),
      });
    }
    this.shell.setList({
      rows,
      empty: wanted
        ? { icon: "search", title: "No classes match that search", text: "Check the spelling, or search for less of the name." }
        : { title: "There are no classes yet", text: "While there are none, accounts go straight into the game with no character page. Start the first one with New class." },
    });
  }

  private chrome(): void {
    const d = this.draft;
    const { shell } = this;
    if (!d) {
      shell.setRecord(null);
      shell.setState(null);
      shell.setActions({ open: false, busy: this.pending ? "other" : null });
      shell.setTabs(null);
      shell.setBanner(this.data.ready ? null : { tone: "danger", icon: "alert", text: "The classes table could not be made when the game server started, so nothing can be saved. The server log says why." });
      return;
    }
    const s = this.sub;
    const saved = (s ? s.id : this.originalId) !== null;
    if (s) shell.setRecord({ title: String(s.name || "").trim() || "New subclass", note: `Subclass of ${d.name}`, thumb: thumb(null, { size: "lg", fallback: "layers" }) });
    else shell.setRecord({ title: String(d.name || "").trim() || "New class", note: "Class", thumb: thumb(null, { size: "lg", fallback: "sword" }) });
    const state: RecordState = this.pending?.kind === "save" ? "saving" : this.refused ? "error" : !saved ? "new" : this.dirty ? "unsaved" : "saved";
    shell.setState(state);
    const deleting = this.pending?.kind === "delete";
    shell.setActions({
      open: true, dirty: this.dirty,
      busy: this.pending ? (this.pending.kind === "save" ? "save" : deleting ? "delete" : "other") : null,
      canSave: this.data.ready, canDuplicate: saved && (!s || !this.subclassesFull()), canDelete: saved,
      extra: s ? [button(`Back to ${d.name}`, () => void this.backToClass(), { icon: "back", fold: true, kind: "quiet" })] : [],
      why: { duplicate: saved ? this.subclassesFull() : "Save it first, then it can be copied", delete: "It has not been saved, so there is nothing to delete" },
    });
    const under = subclassesOf(this.data, this.originalId).length;
    shell.setTabs(this.section, this.problemsByTab(), s || !under ? {} : { subclasses: under }, { tabs: this.tabs });
    shell.setBanner(this.data.ready ? null : { tone: "danger", icon: "alert", text: "The classes table could not be made when the game server started, so nothing can be saved. The server log says why." });
  }

  private setSection(tab: string): void {
    if (this.sub) this.subTab = tab;
    else this.tab = tab;
  }

  private switchTab(tab: string): void {
    this.setSection(tab);
    this.renderForm();
  }

  private renderForm(): void {
    if (!this.tabs.some((tab) => tab.id === this.section)) this.setSection("general");
    this.shell.setKind("classes", this.sub ? "subclasses" : "classes");
    this.chrome();
    this.live = [];
    if (!this.ready) return;
    if (!this.draft) {
      const box = this.shell.idle("Pick a class from the list on the left, or start a new one.", this.data.classes.length === 0 ? "Start the first one." : null);
      box.appendChild(button("New class", () => void this.newEntry(), { icon: "plus", kind: "primary" }));
      return;
    }
    this.shell.setProblems(this.problemLines(), false);
    // (only the tree has something beside it: the talent picked)
    const tree = this.sub !== null && this.section === "talents";
    const { main, aside } = this.shell.page(`${this.opened}:${this.section}`, { aside: tree });
    main.classList.add("ce-compact");

    if (this.sub && tree) {
      main.parentElement!.classList.add("ce-talents");
      this.renderTalents(main, aside, this.sub);
      return this.paintLive();
    }
    if (this.sub) this.renderSubclass(main, this.sub);
    else if (this.tab === "spells") this.renderSpells(main, this.draft, "class");
    else if (this.tab === "subclasses") this.renderSubclasses(main);
    else if (this.tab === "items") this.renderItems(main);
    else if (this.tab === "stats") this.renderStats(main);
    else this.renderGeneral(main);
    this.paintLive();
  }

  private renderGeneral(main: HTMLElement): void {
    const about = this.titled(main, "Class", "What players see on the character page");
    about.appendChild(this.field({ key: "name", label: "Name", type: "text", maxLength: this.data.nameMax, wide: true, hint: "Shown on the character page. Must be unique. It can be changed later: characters keep their class." }, "name"));
    about.appendChild(this.field({ key: "description", label: "Description", type: "textarea", rows: 2, maxLength: this.data.descriptionMax, wide: true, hint: "A sentence or two about the class, shown when a player picks it." }, "description"));
    if (!knowsLooks(this.data)) return;
    const looks = this.titled(main, "Look", "A buff every character of this class has, all the time. It changes only how they look");
    looks.append(...this.lookFields(this.draft!, "Particles that follow the character, for everyone near to see. Made in the particle editor, which can also place one by the way the character faces."));
  }

  private lookFields(of: { look_style?: LookStyle }, hint: string): HTMLElement[] {
    const particles = this.field(particlesField("look", "Particles", hint, this.data.particles ?? []), "look");
    const style = of.look_style;
    // (a server from before looks had a color sends none)
    if (!style) return [particles];
    return [
      this.field({ key: "name", label: "Buff name", type: "text", maxLength: this.data.nameMax, wide: true, hint: "What the buff is called. Without one it has the name above." }, "look_style.name", style),
      particles,
      this.field({ key: "color", label: "Color of the body", type: "color", emptyColor: "#000000", clearLabel: "No color", hint: "The character is colored all over. Without one they keep their own colors." }, "look_style.color", style),
      this.field({ key: "strength", label: "Strength of the color", type: "number", min: 0, max: 100, step: 1, unit: "%", hint: "At 100 nothing is left of their own colors, only the light and dark of them." }, "look_style.strength", style),
      this.field({ key: "transparency", label: "Transparency", type: "number", min: 0, max: TRANSPARENCY_MAX, step: 1, unit: "%", hint: "0 is solid. 50 shows half of what is behind them.", wide: true }, "look_style.transparency", style),
      this.field({ key: "edge", label: "Color of the edge", type: "color", emptyColor: "#000000", clearLabel: "No edge", hint: "A soft edge around the character. A dark color makes it smoke, a light one a glow." }, "look_style.edge", style),
      this.field({ key: "edge_strength", label: "Strength of the edge", type: "number", min: 0, max: 100, step: 1, unit: "%", hint: "How much the edge covers what is behind it." }, "look_style.edge_strength", style),
      this.field({ key: "flames", label: "Color of the flames", type: "color", emptyColor: "#000000", clearLabel: "No flames", hint: "Ragged smoke that rises off the lower body." }, "look_style.flames", style),
      this.field({ key: "flames_strength", label: "Strength of the flames", type: "number", min: 0, max: 100, step: 1, unit: "%", hint: "How much the flames cover what is behind them." }, "look_style.flames_strength", style),
      this.field({ key: "flames_light", label: "Color of the streaks", type: "color", emptyColor: "#000000", clearLabel: "None", hint: "The lit streaks in the flames. They shine at night." }, "look_style.flames_light", style),
      this.field({ key: "flames_light2", label: "Second color of the streaks", type: "color", emptyColor: "#000000", clearLabel: "None", hint: "Some of the streaks have this one." }, "look_style.flames_light2", style),
      this.field({ key: "eyes", label: "Color of the eyes", type: "color", emptyColor: "#000000", clearLabel: "Their own", hint: "The eyes burn in it, with wisps that rise off them. They shine at night." }, "look_style.eyes", style),
      this.field({ key: "eyes_strength", label: "Strength of the eyes", type: "number", min: 0, max: 100, step: 1, unit: "%", hint: "How strongly the eyes burn." }, "look_style.eyes_strength", style),
    ];
  }

  // -------------------------------------------------------------- subclasses

  /** Why the class can have no more subclasses, or undefined. */
  private subclassesFull(): string | undefined {
    const max = this.data.subclassesMax;
    return max !== undefined && subclassesOf(this.data, this.originalId).length >= max ? `A class has ${max} subclasses at most.` : undefined;
  }

  private renderSubclasses(main: HTMLElement): void {
    const all = subclassesOf(this.data, this.originalId);
    const part = card(main, "Subclasses", "What a character of this class can pick to become, each with its own spells, passive, resource and look");
    if (all.length) titleCount(part.root, all.length);
    if (all.length === 0) empty(part.body, "layers", "No subclasses", "Characters of this class have only the class itself. Add a subclass below to give them a choice.");
    const rows = el("div", "tl-rows");
    for (const s of all) {
      const row = el("div", "tl-row"), words = el("div", "tl-row-words"), controls = el("div", "tl-row-controls");
      words.append(el("span", "tl-row-title", s.name), el("span", "tl-row-note", subclassNote(s)));
      const open = button("Open", () => void this.openSubclass(subclassDraft(s), false), { small: true });
      open.setAttribute("aria-label", `Open the subclass ${s.name}`);
      controls.append(open, iconButton("trash", `Delete ${s.name}`, () => void this.deleteSubclass(s), { danger: true, size: 15 }));
      row.append(thumb(null, { fallback: "layers" }), words, controls);
      rows.appendChild(row);
    }
    if (all.length) part.body.appendChild(rows);
    if (all.length && this.draft!.default_subclass !== undefined) {
      const first = this.titled(main, "Default subclass", "What a character of this class is until its player activates one");
      first.appendChild(this.field({
        key: "default_subclass", label: "Default subclass", type: "select", wide: true, options: () => [{ value: "", label: "None" }, ...all.map((s) => ({ value: s.id!, label: s.name }))],
        hint: "Characters that have none get it from their first login on, with its passive, resource and look, and its spells at their levels. Activating another one is free the first time.",
      }, "default_subclass"));
    }
    const add = button("Add subclass", () => void this.openSubclass(blankSubclass(this.originalId!), true), { icon: "plus", add: true });
    main.appendChild(add);
    this.whyNot(main, add, this.originalId === null ? "Save the class first, then it can have subclasses." : this.subclassesFull());
  }

  private renderSubclass(main: HTMLElement, s: Subclass): void {
    if (this.subTab === "spells") this.renderSpells(main, s, "subclass");
    else if (this.subTab === "passive") this.renderPassive(main, s);
    else if (this.subTab === "resource") this.renderResource(main, s);
    else {
      const about = this.titled(main, "Subclass", "What players see in the window where they pick one");
      about.append(
        this.field({ key: "name", label: "Name", type: "text", maxLength: this.data.nameMax, hint: "Must be unique in the class. It can be changed later: characters keep their subclass." }, "name"),
        this.field({ key: "role", label: "Role", type: "text", maxLength: this.data.roleMax, suggestions: () => this.data.roles ?? [], hint: "What it does in a group, in a word or two. Shown beside its name and in party frames. Roles already in use are offered as you type." }, "role"),
        this.field({ key: "description", label: "Description", type: "textarea", rows: 2, maxLength: this.data.descriptionMax, wide: true, hint: "A sentence or two on how it plays." }, "description"),
      );
      if (!knowsLooks(this.data)) return;
      const looks = this.titled(main, "Look", "A buff every character with this subclass has, all the time. It changes only how they look");
      looks.append(...this.lookFields(s, "Particles that follow the character, for everyone near to see, together with the look of the class. Made in the particle editor."));
    }
  }

  private renderPassive(main: HTMLElement, s: Subclass): void {
    const about = this.titled(main, "Passive", "What is always on for a character with this subclass, in the words players read");
    about.append(
      this.field({ key: "passive_name", label: "Passive name", type: "text", maxLength: this.data.nameMax, wide: true }, "passive_name"),
      this.field({ key: "passive_text", label: "Passive text", type: "textarea", rows: 2, maxLength: this.data.passiveTextMax, wide: true, hint: "Only words: write here what the rules below do. Changing one does not change the other." }, "passive_text"),
    );
    renderRuleForm(main, {
      entries: s.passives, types: this.data.passiveTypes ?? [], max: this.data.passivesMax ?? 10, path: "passives", words: RULE_WORDS,
      none: { title: "No rules", text: "The passive is only text until it has a rule. Add one below to make it do something." },
      particles: this.data.particles ?? [], spells: () => this.spellOptions(), errors: this.fieldErrors,
      field: (field, target, path, onChange) => this.field(field, path, target, onChange),
      changed: () => {
        this.dirty = true;
        this.refused = false;
        this.renderForm();
      },
    });
  }

  private renderTalents(main: HTMLElement, aside: HTMLElement, s: Subclass): void {
    s.talents ??= { gates: [], nodes: [] };
    // the spells of the class and the subclass first: a talent is mostly about one of them
    const own = new Set([...s.spells, ...this.draft!.spells].map((e) => e.spell)), all = this.spellOptions();
    const spells = [...all.filter((o) => own.has(String(o.value))), ...all.filter((o) => !own.has(String(o.value)))];
    renderTalents(main, aside, {
      tree: s.talents, data: this.data, key: `${this.opened}:${s.id}`, spells: () => spells, particles: this.data.particles ?? [], errors: this.fieldErrors,
      field: (field, target, path, onChange) => this.field(field, path, target, onChange),
      problem: (message) => this.entryError(message),
      touched: (path) => this.touched(path, null),
      pick: (title, options, onPick, current) => this.fields.openAssetPicker(title, options, (option) => onPick(String(option.value)), { current, fallback: "wand" }),
      changed: () => {
        this.dirty = true;
        this.refused = false;
        this.renderForm();
      },
      redraw: () => this.renderForm(),
    });
  }

  private renderResource(main: HTMLElement, s: Subclass): void {
    const part = this.titled(main, "Resource", "Something the subclass builds up with some spells and spends with others, shown as a bar of its own");
    const has = { on: s.resource !== null };
    part.appendChild(this.field(
      { key: "on", label: "Has a resource", type: "switch", wide: true, rerender: true, hint: "Spells fill it with the effect that gains a resource, and use it up with the effect that spends it." },
      "resource", has, () => {
        s.resource = has.on ? blankResource(this.data) : null;
        for (const path of Object.keys(this.fieldErrors)) if (path.startsWith("resource.")) delete this.fieldErrors[path];
      },
    ));
    const resource: Resource | null = s.resource;
    if (!resource) return;
    part.append(
      this.field({ key: "name", label: "Resource name", type: "text", maxLength: this.data.nameMax, hint: "Written on the bar." }, "resource.name", resource),
      this.field({ key: "max", label: "Most at once", type: "number", min: 1, max: this.data.resourceMax, step: 1, hint: "The bar is full at this many. What is gained past it is lost." }, "resource.max", resource),
      this.field({ key: "color", label: "Bar color", type: "color" }, "resource.color", resource),
      this.field({ key: "decaySeconds", label: "One is lost every", type: "number", min: 0, step: 1, unit: "seconds", hint: "Only outside combat. At 0 none is ever lost." }, "resource.decaySeconds", resource),
    );
  }

  /** Turns a button off, and says why under it. */
  private whyNot(parent: HTMLElement, btn: HTMLButtonElement, why: string | undefined): void {
    if (!why) return;
    forbid(btn, why);
    const said = el("p", "tl-why");
    said.append(icon("lock", 13), el("span", "", why));
    parent.appendChild(said);
  }

  private renderStats(main: HTMLElement): void {
    const stats = this.titled(main, "Base stats", "What a new character of this class starts with at level 1. Levelling works as for every character");
    for (const key of STAT_KEYS) {
      const rule = this.data.numbers[key];
      if (!rule) continue;
      stats.appendChild(this.field({
        key, label: rule.label, type: "number", min: rule.min, max: rule.max, step: 1, unit: PERCENT.has(key) ? "%" : undefined,
        hint: `${rule.hint} From ${rule.min} to ${rule.max}.`,
      }, key));
    }
  }

  /** The spells it learns: a short row each, side by side. */
  private renderSpells(main: HTMLElement, d: { spells: ClassSpell[] }, owner: "class" | "subclass"): void {
    if (d.spells.length === 0) {
      const none = el("section", "tl-card");
      empty(none, "wand", "No spells", owner === "class"
        ? "Characters of this class learn no spells. Add one below; level 1 spells are known from the start."
        : "This subclass teaches nothing beyond the spells of its class. Add one below.");
      main.appendChild(none);
    }
    this.renderEntries(main, d.spells, {
      path: "spells", one: "spell", title: "Spells", lead: owner === "class" ? "Level 1 spells are known from the start" : "Level 1 spells are learned when the subclass is picked",
      fields: (entry) => [
        { key: "spell", label: "Spell", type: "asset", assets: () => this.spellOptions(), fallback: "wand", rerender: true, hint: this.spell(entry.spell)?.description || "Made in the spell editor." },
        { key: "level", label: "Level", type: "number", min: 1, max: this.data.levelMax, step: 1, hint: "The level it is learned at." },
      ],
    });

    const add = button("Add spell", () => {
      const used = new Set(d.spells.map((s) => lower(s.spell)));
      const top = d.spells.reduce((m, s) => Math.max(m, Number(s.level) || 1), 1);
      d.spells.push({ spell: this.data.spells.find((s) => !used.has(lower(s.name)))?.name ?? "", level: top });
      this.dirty = true;
      this.refused = false;
      delete this.fieldErrors.spells;
      this.renderForm();
    }, { icon: "plus", add: true });
    main.appendChild(add);
    this.whyNot(main, add, this.data.spells.length === 0 ? "There are no spells yet. Make them in the spell editor (/se)."
      : d.spells.length >= this.data.spellsMax ? `A ${owner} learns ${this.data.spellsMax} spells at most.` : undefined);
  }

  /** Things of one kind in one card: what each is, its number and a way to remove it, on one line. */
  private renderEntries<T extends object>(main: HTMLElement, entries: T[], list: { path: string; one: string; title: string; lead: string; fields: (entry: T) => Field[] }): void {
    if (entries.length === 0) return;
    const part = card(main, list.title, list.lead), rows = el("div", "ce-entries");
    titleCount(part.root, entries.length);
    entries.forEach((entry, index) => {
      const at = `${list.path}.${index}`, row = el("div", "ce-entry");
      row.append(...list.fields(entry).map((field) => this.field(field, `${at}.${field.key}`, entry)));
      row.appendChild(iconButton("trash", `Remove ${list.one} ${index + 1}`, () => {
        entries.splice(index, 1);
        this.dirty = true;
        this.refused = false;
        // positions changed, so the problems reported by position no longer line up
        for (const path of Object.keys(this.fieldErrors)) if (path.startsWith(list.path)) delete this.fieldErrors[path];
        this.renderForm();
      }, { danger: true, size: 14 }));
      // what the server said about it as a whole
      const wrong = this.fieldErrors[at];
      if (wrong) row.appendChild(this.entryError(wrong));
      rows.appendChild(row);
    });
    part.body.appendChild(rows);
  }

  /** The items a new character starts with, as the spells. */
  private renderItems(main: HTMLElement): void {
    const d = this.draft!;
    if (d.items.length === 0) {
      const none = el("section", "tl-card");
      empty(none, "bag", "No starter items", "New characters of this class start with an empty inventory. Add an item below.");
      main.appendChild(none);
    }
    this.renderEntries(main, d.items, {
      path: "items", one: "item", title: "Starter items", lead: "In the inventory from the start",
      fields: (entry) => [
        { key: "item", label: "Item", type: "asset", assets: () => this.itemOptions(), fallback: "bag", rerender: true, hint: this.item(entry.item)?.description || "Made in the item editor." },
        { key: "quantity", label: "Quantity", type: "number", min: 1, max: this.data.quantityMax, step: 1, hint: "How many of it." },
      ],
    });

    const add = button("Add item", () => {
      const used = new Set(d.items.map((i) => lower(i.item)));
      d.items.push({ item: this.data.items.find((i) => !used.has(lower(i.name)))?.name ?? "", quantity: 1 });
      this.dirty = true;
      this.refused = false;
      delete this.fieldErrors.items;
      this.renderForm();
    }, { icon: "plus", add: true });
    main.appendChild(add);
    this.whyNot(main, add, this.data.items.length === 0 ? "There are no items yet. Make them in the item editor (/ie)."
      : d.items.length >= this.data.itemsMax ? `A class starts with ${this.data.itemsMax} items at most.` : undefined);
  }

  private itemOptions(): AssetOption[] {
    return this.data.items.map((i) => ({ value: i.name, label: i.name, image: i.icon }));
  }

  private spellOptions(): AssetOption[] {
    return this.data.spells.map((s) => ({ value: s.name, label: s.name, image: s.icon }));
  }

  private entryError(message: string): HTMLElement {
    const line = el("p", "tl-field-error");
    line.setAttribute("role", "alert");
    line.append(icon("alert", 13), el("span", "", message));
    return line;
  }

  private paintLive(): void {
    if (!this.draft) return;
    for (const paint of this.live) paint();
  }

  // ------------------------------------------------------------------ fields

  private titled(parent: HTMLElement, title: string, lead = ""): HTMLElement {
    const grid = el("div", "tl-fields");
    card(parent, title, lead).body.appendChild(grid);
    return grid;
  }

  private field(field: Field, path: string, target: object = this.sub ?? this.draft!, onChange?: () => void): HTMLElement {
    const wrap = this.fields.renderField({ ...field, path }, target, () => {
      onChange?.();
      this.touched(path, wrap);
    }, { error: this.fieldErrors[path] });
    // (its hint is read on hover: css/classeditor.css hides the line of it)
    if (field.hint) wrap.title = field.hint;
    return wrap;
  }

  private touched(path: string, wrap: HTMLElement | null): void {
    this.dirty = true;
    this.refused = false;
    if (this.fieldErrors[path]) {
      delete this.fieldErrors[path];
      setFieldError(wrap, null);
    }
    // a spell's own field put right: what was said about the spell as a whole goes too
    const entry = /^(talents\.nodes\.\d+\.options\.\d+\.)?spells\.\d+/.exec(path)?.[0];
    if (entry) delete this.fieldErrors[entry];
    if (path.startsWith("spells")) delete this.fieldErrors.spells;
    const held = /^items\.\d+/.exec(path)?.[0];
    if (held) delete this.fieldErrors[held];
    if (path.startsWith("items")) delete this.fieldErrors.items;
    this.shell.setProblems(this.problemLines(), false);
    this.chrome();
    this.paintLive();
    if (path === "name" && !this.sub) this.renderList();
  }

  // ----------------------------------------------------------------- opening

  private async mayLeave(): Promise<boolean> {
    return !this.dirty || !this.draft || this.shell.discard(this.sub ? this.sub.name || "New subclass" : this.draft.name || "New class");
  }

  private async backToClass(): Promise<void> {
    if (!this.sub || !(await this.mayLeave())) return;
    this.showClass();
    this.renderForm();
  }

  /** Opens a subclass in the place of its class. `fresh`: it is not saved yet. */
  private async openSubclass(s: Subclass, fresh: boolean): Promise<void> {
    if (!(await this.mayLeave())) return;
    this.showClass();
    this.sub = s;
    this.subTab = "general";
    this.dirty = fresh;
    // the list shows the class as it was last saved
    this.renderList();
    this.renderForm();
    if (fresh) this.shell.focusField("name");
  }

  private async duplicateSubclass(s: Subclass): Promise<void> {
    const copy = { ...subclassDraft(s), id: null, name: `${s.name} copy`.slice(0, this.data.nameMax) };
    await this.openSubclass(copy, true);
  }

  private open(draft: CharacterClass, originalId: number | null, dirty: boolean): void {
    this.originalId = originalId;
    this.draft = draft;
    this.sub = null;
    this.dirty = dirty;
    this.refused = false;
    this.clearProblems();
    this.opened++;
    this.renderList();
    this.renderForm();
  }

  private async select(id: number | null): Promise<void> {
    if (id === null) return;
    if (id === this.originalId) return this.backToClass();
    if (!(await this.mayLeave())) return;
    const c = this.find(id);
    if (!c) return;
    this.open(clone(c), id, false);
  }

  private async newEntry(): Promise<void> {
    if (!(await this.mayLeave())) return;
    this.open(this.blank(), null, true);
    this.shell.focusField("name");
  }

  private async duplicate(c: CharacterClass | null): Promise<void> {
    if (!c || !(await this.mayLeave())) return;
    const copy = clone(c);
    copy.id = null;
    // (the copy has no subclasses yet)
    if (copy.default_subclass !== undefined) copy.default_subclass = null;
    copy.name = `${copy.name} copy`.slice(0, this.data.nameMax);
    this.open(copy, null, true);
    this.shell.focusField("name");
  }

  // ----------------------------------------------------------------- actions

  private save(): void {
    if (!this.draft || this.pending) return;
    this.fieldErrors = this.sub ? subclassErrors(this.sub, this.data) : this.validate();
    if (Object.keys(this.fieldErrors).length > 0) {
      this.refused = true;
      this.showProblems();
      return;
    }
    if (this.sub) return this.beginRequest("save", "CLASS_EDITOR_SAVE_SUBCLASS", subclassPacket(this.sub, this.data.passiveTypes ?? [], this.data.talentTypes), String(this.sub.name).trim(), this.sub);
    const d = this.draft;
    this.beginRequest("save", "CLASS_EDITOR_SAVE", {
      id: this.originalId, name: String(d.name ?? "").trim(), description: String(d.description ?? ""),
      ...Object.fromEntries(STAT_KEYS.map((k) => [k, d[k]])),
      spells: d.spells.map((s) => ({ spell: s.spell, level: s.level })),
      items: d.items.map((i) => ({ item: i.item, quantity: i.quantity })),
      ...(knowsLooks(this.data) ? { look: String(d.look ?? "") } : {}),
      ...(d.look_style ? { look_style: d.look_style } : {}),
      ...(d.default_subclass !== undefined ? { default_subclass: Number(d.default_subclass) || null } : {}),
    }, String(d.name ?? ""));
  }

  private async deleteEntry(c: CharacterClass | null): Promise<void> {
    if (!c || c.id === null || this.pending || !this.find(c.id)) return;
    const others = this.data.classes.length - 1;
    const under = subclassesOf(this.data, c.id).length;
    const agreed = await this.shell.confirmDelete(c.name, [
      "This cannot be undone.",
      "Characters already of this class keep their stats and spells and go on playing. They learn no more of its spells.",
      ...(under ? [`Its ${count(under, "subclass", "subclasses")} can no longer be picked.`] : []),
      others === 0
        ? "It is the last class: with none left, accounts go straight into the game again, with no character page."
        : "New characters can no longer choose it.",
    ]);
    if (!agreed || this.pending) return;
    this.beginRequest("delete", "CLASS_EDITOR_DELETE", { id: c.id }, c.name);
  }

  private async deleteSubclass(s: Subclass): Promise<void> {
    if (s.id === null || this.pending) return;
    const agreed = await this.shell.confirmDelete(s.name, [
      "This cannot be undone.",
      `Characters with this subclass lose its spells, passive, resource and look. They keep the spells of ${this.draft?.name ?? "their class"} and are asked to pick again.`,
    ], "subclass");
    if (!agreed || this.pending) return;
    this.beginRequest("delete", "CLASS_EDITOR_DELETE_SUBCLASS", { id: s.id }, s.name, s);
  }

  /** `sub`: the subclass it is about, when it is not about a class. */
  private beginRequest(kind: "save" | "delete", packet: string, data: any, name: string, sub?: Subclass): void {
    this.pending = { kind, packet, name, sub: !!sub, id: sub?.id ?? null };
    if (this.pendingTimer) clearTimeout(this.pendingTimer);
    this.pendingTimer = setTimeout(() => {
      if (this.pending?.packet !== packet) return;
      this.endRequest();
      if (kind === "save") this.refused = true;
      this.chrome();
      toast("The server did not answer in time, so nothing was confirmed.", "error");
      this.askForList();
    }, 15000);
    this.shell.send({ type: "request", packet, data });
    this.chrome();
  }

  private endRequest(): void {
    if (this.pendingTimer) clearTimeout(this.pendingTimer);
    this.pendingTimer = null;
    this.pending = null;
    this.chrome();
  }
}

new ClassEditorBridge();

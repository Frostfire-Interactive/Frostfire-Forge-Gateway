import { EditorShell, type ListRow, type RecordState } from "./tooleditor.js";
import { FieldRenderer, setFieldError, type Field } from "./toolfields.js";
import { button, card, count, el, noticeDialog, shown, thumb, toast } from "./toolkit.js";
import { KINDS, type KindId } from "./professioneditorrules.js";
import { homeOf } from "./professionsections.js";
import { clone, lower, type EditorData, type Page, type Tab } from "./professiontab.js";
import { recipesTab } from "./professiontabrecipes.js";
import { professionsTab } from "./professiontabprofessions.js";
import { activitiesTab } from "./professiontabactivities.js";
import { stationsTab } from "./professiontabstations.js";
import { placementTab } from "./professiontabplacement.js";
import { rulesTab } from "./professiontabrules.js";
import { areasTab } from "./professiontabareas.js";

// The profession editor's window: professions, the activities they are made of, kinds of station, and the stations placed on
// the map the admin is on, each a part of its own (professiontab*.ts). Recipes, rule sets and gathering areas
// are opened from inside the profession they are of, and the list stays on it. This holds the one record that is
// open and talks to the game window: it opens, checks, saves and deletes records for all the parts, which say what their
// records are.

const TABS: Record<KindId, Tab> = {
  professions: professionsTab, activities: activitiesTab, stations: stationsTab, placement: placementTab, recipes: recipesTab, rules: rulesTab, areas: areasTab,
};
const kindOf = (id: KindId) => KINDS.find((kind) => kind.id === id)!;

const NO_GAINS = { after: 0, chance: 0, points: 0 };
const NOTHING: EditorData = {
  here: "", recipes: [], stations: [], stationKinds: [], professions: [], activities: [], rules: [], areas: [], readyAreas: true, animations: [], character: { body: null, head: null }, activityTexts: [],
  creatures: [], items: [], itemIcons: {}, itemOptions: [], consumables: [], sprites: [], icons: [], primaryMax: 0,
  defaults: { ranks: [], gains: { orange: NO_GAINS, yellow: NO_GAINS, green: NO_GAINS, gray: NO_GAINS }, areaSize: 0 },
  limits: {
    materialsMax: 0, quantityMax: 0, coordinateMax: 0, toolsMax: 0, craftMsMax: 0, ranksMax: 0, stationSizeMin: 0, stationSizeMax: 0,
    activity: { name: 0, verb: 0, text: 0, steps: 0, ms: 0, reach: 0, walk: 0, uses: 0, quantity: 0, level: 0, wait: 0, stays: 0, rests: 0, around: 0, hits: 0, misses: 0 },
    rule: { name: 0, gives: 0, tools: 0, quantity: 0, xp: 0, chanceMin: 0, types: 0, creatures: 0, perLevel: 0 },
    area: { radiusMin: 0, radiusMax: 0, sizeMin: 0, sizeMax: 0, nodesMax: 0, respawnMax: 0, coordinateMax: 0 },
  },
};

/** What is said after "Saved" or "Deleted": of the part, then of the server. */
const said = (done: string | undefined, notes: string[] | undefined): string[] => [...(done ? [done] : []), ...(notes ?? [])];

/** The page a record was opened from, or is listed on: where its button back goes. */
interface Home { kind: KindId; id: number | string; section: string }
interface Change { kind: "save" | "delete"; packet: string; name: string; tab: Tab; id: number | string | null }
interface Other { kind: "other"; packet: string; done: (id: number) => void; said?: string }
type Pending = Change | Other;

class ProfessionEditorBridge implements Page {
  data: EditorData = NOTHING;
  picked: number | null = null;
  section = "";

  private ready = false;
  private tab: Tab = professionsTab;
  private draft: any = null;
  private home: Home | null = null;
  private opened = 0;
  private dirty = false;
  private refused = false;
  private fieldErrors: Record<string, string> = {};
  private otherProblems: string[] = [];
  private pending: Pending | null = null;
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;
  private summaryEl: HTMLElement | null = null;

  private shell = new EditorShell({
    tool: "Profession Editor",
    kinds: KINDS.map((kind) => ({ ...kind })),
    onKind: (id) => void this.toKind(id as KindId),
    // every record is sent: a search only filters what is shown
    onSearch: () => this.renderList(),
    liveSearch: true,
    onNew: () => void this.add(),
    onSave: () => this.save(),
    onDelete: () => void this.deleteEntry(this.tab, this.draft ? this.tab.idOf(this.draft) : null),
    onTab: (id) => this.toSection(id),
  });

  private fields = new FieldRenderer({ rerender: () => this.renderForm() });

  constructor() {
    this.shell.waiting(() => this.ask());
    this.shell.connect((msg) => this.onMessage(msg));
    window.addEventListener("beforeunload", () => this.send({ type: "preview", map: null }));
  }

  send(message: object): void {
    this.shell.send(message);
  }

  private ask(): void {
    this.send({ type: "request", packet: "PROFESSION_EDITOR_LIST", data: null });
  }

  /** The part whose records are listed: the open record's, or the one it was opened from inside of. */
  private get listed(): Tab {
    return kindOf(this.tab.kind).inside ? TABS[this.home?.kind ?? "professions"] : this.tab;
  }

  private onMessage(msg: any): void {
    switch (msg.type) {
      case "data":
        this.adopt(msg.data);
        this.renderList();
        this.renderForm();
        break;
      case "result": {
        const { pending } = this;
        const mine = !!pending && (!msg.action || msg.action === pending.packet);
        if (!mine) {
          if (msg.action === "PROFESSION_EDITOR_PREVIEW_AREA") return this.tab.message?.(msg, this.draft, this);
          this.adopt(msg.data);
          if (!msg.ok) this.report(msg.errors?.length ? msg.errors : ["The server refused that."]);
          this.renderList();
          if (this.ready) this.renderForm();
          return;
        }
        this.endRequest();
        if (pending.kind === "other") this.onOtherResult(msg, pending);
        else if (pending.kind === "save") this.onSaveResult(msg, pending.name);
        else this.onDeleteResult(msg, pending);
        this.renderList();
        break;
      }
      case "updated":
        toast(`${shown(msg.by)} changed something here. The lists show it as it is now.`);
        this.ask();
        break;
      case "standing":
      case "preview":
        this.tab.message?.(msg, this.draft, this);
        break;
    }
  }

  /** Takes the records a message carries. `follow`: what is open is shown as it is now, unless it is being changed here. */
  private adopt(data: EditorData | undefined, follow = true): void {
    if (!data) return;
    // What the game drew of the open record was on the map the admin was on.
    if (this.ready && lower(data.here) !== lower(this.data.here)) this.tab.left?.(this);
    this.ready = true;
    this.data = { ...this.data, ...data };
    this.shell.arrived();
    this.countAll();
    if (!follow || !this.draft || this.dirty || this.pending) return;
    // The map it has stations of may be another one now.
    const id = this.tab.kind === "placement" ? this.data.here : this.tab.idOf(this.draft);
    if (id === null) return;
    this.draft = this.tab.draftOf(id, this.data);
    // deleted by someone else
    if (!this.draft) this.toHome();
    if (this.picked !== null && this.picked >= this.data.stations.length) this.picked = null;
    this.sendPreview();
  }

  private onSaveResult(msg: any, name: string): void {
    if (!msg.ok) {
      this.adopt(msg.data, false);
      this.refused = true;
      this.refuse(msg.fields ?? {}, msg.errors?.length ? msg.errors : ["The server refused the save."]);
      return;
    }
    this.tab.left?.(this);
    this.dirty = false;
    this.refused = false;
    this.clearProblems();
    this.adopt(msg.data, false);
    // a new record is the one the server names, else the one of its name in the list that came back
    const id = this.tab.idOf(this.draft) ?? msg.id ?? this.tab.rows(this.data).find((row) => lower(row.name) === lower(name))?.id ?? null;
    if (id !== null) this.draft = this.tab.draftOf(id, this.data) ?? this.draft;
    // it may be of another profession now
    if (kindOf(this.tab.kind).inside && this.home?.kind !== "activities") this.home = { kind: "professions", ...homeOf(this.data, this.tab.kind, this.draft) };
    this.sendPreview();
    toast([`Saved ${name}.`, ...said(this.tab.save.done, msg.notes)].join("\n"));
    this.renderForm();
  }

  private onDeleteResult(msg: any, { name, tab, id }: Change): void {
    if (!msg.ok) {
      this.adopt(msg.data, false);
      void noticeDialog(`${name} was not deleted`, msg.errors?.length ? msg.errors : ["The server refused to delete it."]);
      this.renderForm();
      return;
    }
    // Another record may be open: the list deletes one without opening it.
    const open = !!this.draft && this.tab === tab && tab.idOf(this.draft) === id;
    this.adopt(msg.data, !open);
    if (open) this.toHome();
    toast([`Deleted ${name}.`, ...said(tab.remove?.done, msg.notes)].join("\n"));
    this.renderForm();
  }

  private onOtherResult(msg: any, { done, said: words }: Other): void {
    this.adopt(msg.data);
    this.renderForm();
    if (!msg.ok) return void noticeDialog("That was not done", msg.errors?.length ? msg.errors : ["The server refused that."]);
    const lines = [...(words ? [words] : []), ...(msg.notes ?? [])];
    if (lines.length) toast(lines.join("\n"));
    done(Number(msg.id));
  }

  private report(lines: string[]): void {
    if (!this.ready) this.shell.refused(lines, () => this.ask());
    else if (this.draft) {
      this.otherProblems = lines;
      this.shell.setProblems(this.problemLines());
    } else toast(lines.join("\n"), "error");
  }

  // ------------------------------------------------------------------ the game

  /** Tells the game which stations to draw: the ones open here, while they are of the map the admin is on. */
  private sendPreview(): void {
    const d = this.tab.kind === "placement" ? this.draft : null;
    this.send(d
      ? { type: "preview", map: d.map, stations: d.stations.filter((s: any) => Number.isFinite(s.x) && Number.isFinite(s.y)), picked: this.picked }
      : { type: "preview", map: null });
  }

  // ------------------------------------------------------------------ rules

  private problemLines(): string[] {
    const n = Object.keys(this.fieldErrors).length;
    if (n === 0) return this.otherProblems;
    return [`${count(n, "field needs", "fields need")} fixing.`, ...this.otherProblems];
  }

  private clearProblems(): void {
    this.fieldErrors = {};
    this.otherProblems = [];
    this.shell.setProblems([]);
  }

  /** How many problems each tab of the open record has. */
  private problemsByTab(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const path of Object.keys(this.fieldErrors)) {
      const at = this.tab.sectionOf?.(path);
      if (at) counts[at] = (counts[at] ?? 0) + 1;
    }
    return counts;
  }

  /** The fields that are wrong are counted, so `errors` is for what is not of a field. */
  refuse(fields: Record<string, string>, errors: string[] = []): void {
    this.fieldErrors = fields;
    this.otherProblems = Object.keys(fields).length > 0 ? [] : errors;
    const wrong = Object.keys(this.problemsByTab());
    if (wrong.length && !wrong.includes(this.section)) this.section = wrong[0]!;
    this.shell.setProblems(this.problemLines());
    this.renderForm();
  }

  // ------------------------------------------------------------------ render

  private get noun(): string {
    return kindOf(this.tab.kind).noun;
  }

  private renderList(): void {
    if (!this.ready) return;
    const { listed } = this, { noun, icon } = kindOf(listed.kind);
    const wanted = lower(this.shell.query).trim();
    const open = listed === this.tab ? (this.draft ? listed.idOf(this.draft) : null) : this.home?.id ?? null;
    const rows = listed.rows(this.data).filter((row) => !wanted || lower(row.search).includes(wanted)).map((row): ListRow => ({
      id: String(row.id), name: row.name, note: row.note, selected: open !== null && row.id === open, tags: row.tags,
      thumb: thumb(row.image, { fallback: icon }),
      actions: listed.remove && !row.fixed ? [{ icon: "trash", label: `Delete ${row.name}`, danger: true, onClick: () => void this.deleteEntry(listed, row.id) }] : undefined,
      onOpen: () => void this.openRecord(listed, row.id, undefined, undefined, false),
    }));
    this.shell.setList({
      rows,
      empty: wanted ? { icon: "search", title: "Nothing matches that search", text: "Check the spelling, or search for less of the name." } : { title: `No ${noun} yet`, text: "Make the first one with the button above." },
      foot: listed.foot?.(this.data),
    });
  }

  private chrome(): void {
    const { shell, tab, draft } = this;
    const blocked = tab.blocked?.(this.data) ?? null;
    shell.setBanner(blocked ? { tone: "danger", icon: "alert", text: blocked } : null);
    const busy = this.pending?.kind ?? null;
    if (!draft) {
      shell.setRecord(null);
      shell.setState(null);
      shell.setActions({ open: false, busy: busy && "other" });
      shell.setTabs(null);
      return;
    }
    const isNew = tab.idOf(draft) === null, fixed = !!tab.fixed?.(draft);
    const state: RecordState = busy === "save" ? "saving" : busy === "delete" ? "deleting" : fixed ? "readonly" : this.refused ? "error" : isNew ? "new" : this.dirty ? "unsaved" : "saved";
    const name = tab.nameOf(draft).trim(), { icon } = kindOf(tab.kind);
    const why = "This only lists what asks for no profession";
    shell.setState(fixed ? null : state);
    shell.setRecord({
      title: name ? name.charAt(0).toUpperCase() + name.slice(1) : `New ${this.noun}`, note: fixed ? "What anyone can do" : tab.kind === "placement" ? "The map you are on" : this.noun.charAt(0).toUpperCase() + this.noun.slice(1),
      thumb: thumb(tab.imageOf?.(draft, this.data), { size: "lg", fallback: icon }),
    });
    const back = this.home && TABS[this.home.kind].draftOf(this.home.id, this.data);
    shell.setActions({
      open: true, dirty: this.dirty, busy, canSave: !blocked && !fixed, canDelete: !!tab.remove && !isNew && !fixed,
      why: { save: fixed ? why : undefined, delete: fixed ? why : tab.remove ? "It has not been saved, so there is nothing to delete" : "Remove stations one by one, then save" },
      extra: back ? [button(`Back to ${TABS[this.home!.kind].nameOf(back)}`, () => void this.goHome(), { icon: "back", fold: true, kind: "quiet" })] : [],
    });
    const tabs = tab.sections?.(draft, this.data);
    if (tabs && !tabs.some((one) => one.id === this.section)) this.section = tabs[0]?.id ?? "";
    shell.setTabs(tabs ? this.section : null, this.problemsByTab(), {}, { tabs: tabs ?? [], after: tab.afterSections?.(draft, this) });
  }

  redraw(): void {
    this.renderForm();
  }

  private renderForm(): void {
    this.chrome();
    if (!this.ready) return;
    const { tab, draft } = this;
    if (!draft) return void this.shell.idle(tab.idle, tab.rows(this.data).length ? null : "Make the first one with the button on the left.");
    this.shell.setProblems(this.problemLines(), false);
    const { main, aside } = this.shell.page(`${this.opened}:${this.section}`, { aside: true });
    tab.render(main, draft, this);
    tab.aside?.(aside, draft, this);
    const { body } = card(aside, "In plain words", "What this does in the game");
    this.summaryEl = body;
    this.renderSummary();
  }

  private renderSummary(): void {
    this.summaryEl?.replaceChildren(...this.tab.summary(this.draft, this.data).map((line) => el("p", "", line)));
  }

  // ------------------------------------------------------------------ fields

  error(path: string): string | undefined {
    return this.fieldErrors[path];
  }

  field(field: Field, path: string, target: object, after?: () => void): HTMLElement {
    const wrap = this.fields.renderField({ ...field, path }, target, () => {
      after?.();
      this.touched(path, wrap);
    }, { error: this.fieldErrors[path] });
    return wrap;
  }

  private touched(path: string, wrap: HTMLElement): void {
    this.dirty = true;
    this.refused = false;
    if (this.fieldErrors[path]) {
      delete this.fieldErrors[path];
      setFieldError(wrap, null);
    }
    const entry = /^stations\.\d+/.exec(path)?.[0];
    if (entry) {
      delete this.fieldErrors[entry];
      this.picked = Number(entry.split(".")[1]);
      this.sendPreview();
    }
    this.shell.setProblems(this.problemLines(), false);
    this.chrome();
    this.renderSummary();
    this.tab.edited?.(this.draft, this);
  }

  changed(clear?: string): void {
    this.dirty = true;
    this.refused = false;
    if (clear) for (const path of Object.keys(this.fieldErrors)) if (path.startsWith(clear)) delete this.fieldErrors[path];
    this.renderForm();
    this.sendPreview();
    this.tab.edited?.(this.draft, this);
  }

  // ----------------------------------------------------------------- opening

  private async mayLeave(): Promise<boolean> {
    if (!this.dirty || !this.draft) return true;
    return this.shell.discard(this.tab.nameOf(this.draft).trim() || `the new ${this.noun}`);
  }

  private show(tab: Tab, draft: any, dirty: boolean, section = "", home: Home | null = null): void {
    const before = this.listed;
    this.tab.left?.(this);
    this.tab = tab;
    this.draft = draft;
    this.home = home;
    this.section = section;
    this.dirty = dirty;
    this.refused = false;
    this.picked = null;
    this.clearProblems();
    this.shell.setKind(this.listed.kind, tab.kind);
    if (this.listed !== before) this.shell.clearQuery();
    this.countAll();
    this.opened++;
    this.renderList();
    this.renderForm();
    this.sendPreview();
    this.shell.showSelected();
  }

  /** How many of each there are, beside its part's name and over the list. */
  private countAll(): void {
    const { professions, activities, stationKinds, stations } = this.data;
    this.shell.setCounts({ professions: professions.length, activities: activities.length, stations: stationKinds.length, placement: stations.length });
  }

  private async toKind(kind: KindId): Promise<void> {
    const tab = TABS[kind];
    if (tab === this.tab || this.pending || !(await this.mayLeave())) return;
    // There is only the map the admin is on to place stations on: it is opened.
    this.show(tab, kind === "placement" ? tab.draftOf(this.data.here, this.data) : null, false);
  }

  private toSection(id: string): void {
    if (id === this.section) return;
    this.section = id;
    this.renderForm();
  }

  /** The page the open record is on the way back to, or its part with nothing open. */
  private toHome(): void {
    const { home } = this, tab = home ? TABS[home.kind] : this.listed;
    const draft = home ? tab.draftOf(home.id, this.data) : null;
    this.show(tab, draft, false, home?.section);
  }

  private async goHome(): Promise<void> {
    if (!this.pending && (await this.mayLeave())) this.toHome();
  }

  open(kind: KindId, id: number | string | null, preset?: Record<string, unknown>, section?: string): void {
    void this.openRecord(TABS[kind], id, preset, section, true);
  }

  /** `from`: it is opened from the page in view, which its button back leads to. */
  private async openRecord(tab: Tab, id: number | string | null, preset?: Record<string, unknown>, section?: string, from = false): Promise<void> {
    if (this.pending) return;
    const held = this.draft ? this.tab.idOf(this.draft) : null;
    if (id !== null && tab === this.tab && held === id) {
      if (section) this.toSection(section);
      return;
    }
    if (!(await this.mayLeave())) return;
    const draft = id === null ? tab.blank(this.data, preset) : tab.draftOf(id, this.data);
    if (!draft) return;
    const inside = !!kindOf(tab.kind).inside;
    let home: Home | null = null;
    if (from && (inside || tab === activitiesTab)) {
      // From one record inside to another, the way back stays the page both belong to.
      home = kindOf(this.tab.kind).inside ? this.home : held === null ? null : { kind: this.tab.kind, id: held, section: this.section };
    }
    if (inside) home ??= { kind: "professions", ...homeOf(this.data, tab.kind, draft) };
    this.show(tab, draft, id === null, section, home);
    if (id !== null) return;
    this.shell.focusField(tab.newField ?? "name");
    tab.added?.(this);
  }

  /** New: a record of the part listed; on Placement, a station beside the admin. */
  private async add(): Promise<void> {
    const { listed } = this;
    if (listed.create) return this.pending ? undefined : listed.create(this);
    if (listed.kind !== "placement") return this.openRecord(listed, null);
    if (!this.draft) this.show(listed, listed.draftOf(this.data.here, this.data), false);
    if (this.data.stationKinds.length === 0) return toast("There is no kind of station yet. Make one in Stations first.", "warning");
    this.send({ type: "whereAmI", purpose: "add" });
  }

  // ----------------------------------------------------------------- actions

  private save(): void {
    const { tab, draft } = this;
    if (!draft || this.pending || tab.fixed?.(draft)) return;
    const errors = tab.validate(draft, this.data);
    if (Object.keys(errors).length > 0) {
      this.refused = true;
      this.refuse(errors);
      return;
    }
    this.request({ kind: "save", packet: tab.save.packet, name: tab.nameOf(draft).trim(), tab, id: tab.idOf(draft) }, tab.save.data(clone(draft)));
  }

  private async deleteEntry(tab: Tab, id: number | string | null): Promise<void> {
    const target = id === null ? null : tab.draftOf(id, this.data);
    if (!target || !tab.remove || this.pending || tab.fixed?.(target)) return;
    const name = tab.nameOf(target);
    if (!(await this.shell.confirmDelete(name, tab.remove.warning(target), kindOf(tab.kind).noun)) || this.pending) return;
    this.request({ kind: "delete", packet: tab.remove.packet, name, tab, id }, { id });
  }

  act(packet: string, data: object, done: (id: number) => void, words?: string): void {
    if (!this.pending) this.request({ kind: "other", packet, done, said: words }, data);
  }

  reopen(words: string): void {
    const id = this.draft && this.tab.idOf(this.draft);
    const draft = id === null ? null : this.tab.draftOf(id, this.data);
    if (!draft) return;
    this.draft = draft;
    this.dirty = false;
    this.refused = false;
    this.clearProblems();
    this.renderForm();
    toast(words);
  }

  private request(pending: Pending, data: object): void {
    this.pending = pending;
    if (this.pendingTimer) clearTimeout(this.pendingTimer);
    this.pendingTimer = setTimeout(() => {
      if (this.pending !== pending) return;
      this.endRequest();
      if (pending.kind === "save") this.refused = true;
      this.chrome();
      toast("The server did not answer in time, so nothing was confirmed.", "error");
      this.ask();
    }, 15000);
    this.send({ type: "request", packet: pending.packet, data });
    this.chrome();
  }

  private endRequest(): void {
    if (this.pendingTimer) clearTimeout(this.pendingTimer);
    this.pendingTimer = null;
    this.pending = null;
    this.chrome();
  }
}

new ProfessionEditorBridge();

import { groupItems, itemIcon, shelfOf, type ItemListData } from "./itemlist.js";
import {
  ALL_DIRECTIONS, MOUNT_FRAMES, OWN_MOUNT, animationsOf, cellsFor, directionWords, directionsOf, mountsOf, ownSheet, pictureProblem, sheetNameOf, sheetNames, sheetUrl, slotOfFile, wearable, wornSlots,
  type PieceArt, type PreviewAnimation, type PreviewCell, type SpriteUrl, type WornSlot,
} from "./itempreviewmodel.js";
import { OwnArtFiles, type OwnArt } from "./itempreviewfiles.js";
import { PreviewStage, noteLines, type Look } from "./itempreviewstage.js";
import { qualityOf } from "./itemframe.js";
import { resolveSpriteUrl } from "./layeredAnimation.js";
import { FoldedList } from "./listgroups.js";
import { preloadSpriteSheetImage, validateSpriteSheetTemplate } from "./spritesheetParser.js";
import { EditorShell, type ListRow } from "./tooleditor.js";
import { FieldRenderer, type Field } from "./toolfields.js";
import { button, card, count, el, empty, iconButton, openDialog, setIcon, shown, tag, thumb, toast, words } from "./toolkit.js";

// The item preview's window: pick what is worn from the list of items, and see it in every animation of the character's
// sheet, with files of this computer among it that are not in the game. It reads with the item editor's packets and saves nothing.

/** What the game window hands over: the item editor's data, with the character as the game draws it. */
interface PreviewData extends ItemListData {
  drawnSlots?: Record<string, string>;
  spriteSheets?: Record<string, Array<{ name: string }>>;
  character?: { bodySprite: any; headSprite: any };
}

/** A sheet as it was found on the asset server, or in a file of this computer. */
type Sheet = Omit<PieceArt, "sheet">;

const ZOOMS = [1, 2, 3, 4, 5, 6];
const SPEEDS = ["0.25", "0.5", "1", "2"];
/** Marks a mount that is an own file among the mounts to pick from. */
const FILE = "file:";

class ItemPreviewBridge {
  private data: PreviewData = {};
  private slots: WornSlot[] = [];
  private animations: PreviewAnimation[] = [];
  /** The items that can be worn, as the server last sent them. */
  private items: any[] = [];
  private listed = false;
  /** The page is there: the character's sheet was read. */
  private ready = false;
  /** The name of the item, or of the own file, in each slot. */
  private worn = new Map<string, string>();
  private view = { direction: "", mount: "", zoom: 3, speed: "1" };
  private sheets = new Map<string, Promise<Sheet>>();
  /** The sheets looked at so far, by name. */
  private seen = new Map<string, Sheet>();
  /** Counts the changes of what is worn: only the latest is shown. */
  private dressed = 0;
  /** What the animations show now. */
  private shownLook = "";

  private own = new OwnArtFiles({
    slotOf: (name) => slotOfFile(name, this.slots, this.items),
    onChange: (changed, added) => this.onOwn(changed, added),
    say: (text) => toast(text, "warning"),
  });
  private ownEl = el("div", "tl-rows");
  private mountEl: HTMLElement | null = null;
  private wornEl = el("div", "tl-rows");
  private clearBtn = button("Clear all", () => this.clearAll(), { small: true, kind: "quiet" });
  private playButtons: HTMLButtonElement[] = [];
  private fields = new FieldRenderer({ rerender: () => undefined });
  private folded = new FoldedList<any>(() => this.renderList());
  private stage = new PreviewStage({ onOpen: (cell) => this.openLarge(cell), onBuilt: () => this.summarize() });

  private shell = new EditorShell({ tool: "Item Preview", noun: "item", icon: "box", liveSearch: true, onSearch: () => this.renderList() });

  constructor() {
    this.shell.waiting(() => this.ask("ITEM_EDITOR_LIST", null));
    this.shell.connect((msg) => this.onMessage(msg));
    this.takeDrops();
  }

  private ask(packet: string, data: any): void {
    this.shell.send({ type: "request", packet, data });
  }

  private askForItems(): void {
    this.ask("ITEM_EDITOR_SEARCH", { query: "" });
  }

  private onMessage(msg: any): void {
    if (msg.type === "data") void this.onData(msg.data);
    else if (msg.type === "results") this.onItems(Array.isArray(msg.data?.items) ? msg.data.items : []);
    else if (msg.type === "updated") {
      toast(`${shown(msg.by)} changed an item. The list shows it as it is now.`);
      this.askForItems();
    }
  }

  private async onData(data: PreviewData): Promise<void> {
    this.data = data;
    this.slots = wornSlots(data);
    this.shell.arrived();
    this.askForItems();
    if (this.ready) return void this.dress();
    let sheet: any;
    try {
      sheet = await resolveSpriteUrl(data.character?.bodySprite ?? {});
    } catch {
      sheet = null;
    }
    // Another answer was quicker.
    if (this.ready) return;
    this.animations = animationsOf(sheet);
    if (!this.animations.length) {
      const box = this.shell.screen("alert", "The character could not be loaded", "Its sprite sheet did not come from the asset server, so there is no animation to show.");
      box.appendChild(button("Try again", () => this.ask("ITEM_EDITOR_LIST", null), { icon: "refresh" }));
      return;
    }
    const directions = directionsOf(this.animations);
    this.view.direction = directions.includes("down") ? "down" : directions[0] ?? "down";
    this.view.mount = mountsOf(data.spriteSheets)[0]?.sheet ?? "";
    this.ready = true;
    this.buildPage(directions);
    void this.dress();
  }

  private onItems(items: any[]): void {
    this.items = wearable(items, this.slots);
    this.listed = true;
    this.shell.setCount(this.items.length);
    // What was deleted, or goes in another slot now, is taken off.
    for (const [slot, name] of this.worn) if (this.itemIn(slot)?.name !== name) this.worn.delete(slot);
    this.renderList();
    void this.dress();
  }

  private itemIn(slot: string): any | undefined {
    const art = this.own.find(this.worn.get(slot) ?? "");
    if (art?.slot === slot) return { name: art.name, equipment_slot: slot, art };
    return this.items.find((item) => item.name === this.worn.get(slot) && item.equipment_slot === slot);
  }

  // ------------------------------------------------------------- the clothes

  /** Wears an item, in place of what is in its slot, or takes it off when it is worn. */
  private toggle(item: any): void {
    if (this.worn.get(item.equipment_slot) === item.name) this.worn.delete(item.equipment_slot);
    else this.worn.set(item.equipment_slot, item.name);
    this.renderList();
    void this.dress();
  }

  private clear(slot: string): void {
    this.worn.delete(slot);
    this.renderList();
    void this.dress();
  }

  private clearAll(): void {
    this.worn.clear();
    this.renderList();
    void this.dress();
  }

  /** Where the sheet of a worn item is, or of the own file worn in its place. */
  private spriteOf(item: any, sheetSlot: string): SpriteUrl {
    const base = String(this.data.assetServerUrl ?? "");
    return item.art ? ownSheet(base, item.art, sheetSlot) : sheetUrl(base, sheetNameOf(item));
  }

  // ----------------------------------------------- files of this computer

  /** Files can be dropped anywhere in the window. */
  private takeDrops(): void {
    const over = (on: boolean) => document.body.classList.toggle("ip-dropping", on);
    window.addEventListener("dragover", (event) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = this.ready ? "copy" : "none";
      over(this.ready);
    });
    window.addEventListener("dragleave", (event) => { if (!event.relatedTarget) over(false); });
    window.addEventListener("drop", (event) => {
      over(false);
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      if (this.ready) void this.own.drop(event.dataTransfer);
    });
  }

  private onOwn(changed: OwnArt[], added: boolean): void {
    if (added) for (const art of changed) this.wearOwn(art);
    this.renderMounts();
    this.renderList();
    void this.dress();
  }

  private isOwnWorn(art: OwnArt): boolean {
    return art.slot === OWN_MOUNT ? this.view.mount === FILE + art.name : !!art.slot && this.worn.get(art.slot) === art.name;
  }

  private wearOwn(art: OwnArt): void {
    if (art.slot === OWN_MOUNT) this.view.mount = FILE + art.name;
    else if (art.slot) this.worn.set(art.slot, art.name);
  }

  private takeOffOwn(art: OwnArt): void {
    if (!this.isOwnWorn(art)) return;
    if (art.slot === OWN_MOUNT) this.view.mount = mountsOf(this.data.spriteSheets)[0]?.sheet ?? "";
    else this.worn.delete(art.slot);
  }

  private renderOwn(): void {
    this.ownEl.replaceChildren();
    const changed = () => {
      this.renderMounts();
      this.renderList();
      void this.dress();
    };
    if (!this.own.list.length) this.ownEl.appendChild(el("p", "tl-muted", "Drop files anywhere in this window, or add them here."));
    for (const art of this.own.list) {
      const row = el("div", "tl-row ip-own"), said = el("div", "tl-row-words"), worn = this.isOwnWorn(art);
      said.append(el("span", "tl-row-title", art.name), el("span", "tl-row-note", `${art.size}, ${art.frames ? "frames of its own" : "the game's frames"}${art.image.handle ? "" : ". Add it again after a change"}`));
      if (!art.slot) said.append(...noteLines([{ level: "problem", text: "Pick where it is worn" }]));
      const controls = el("div", "tl-row-controls");
      if (art.slot) controls.appendChild(button(worn ? "Take off" : "Wear", () => {
        if (worn) this.takeOffOwn(art);
        else this.wearOwn(art);
        changed();
      }, { small: true }));
      controls.appendChild(iconButton("close", `Remove ${art.name} from this window`, () => {
        this.takeOffOwn(art);
        this.own.remove(art.name);
        changed();
      }, { size: 15 }));
      const slot = el("select", "tl-input tl-select");
      slot.setAttribute("aria-label", `Where ${art.name} is worn`);
      for (const [value, label] of [...(art.slot ? [] : [["", "Worn as"]]), ...this.slots.map((one) => [one.slot, words(one.slot)]), [OWN_MOUNT, "Mount"]] as Array<[string, string]>) {
        const option = el("option", "", label);
        option.value = value;
        slot.appendChild(option);
      }
      slot.value = art.slot;
      slot.addEventListener("change", () => {
        this.takeOffOwn(art);
        art.slot = slot.value;
        this.wearOwn(art);
        changed();
      });
      row.append(said, controls, slot);
      this.ownEl.appendChild(row);
    }
  }

  /** The mounts to pick from change with the own files. */
  private renderMounts(): void {
    const field = this.fields.renderField({ key: "mount", label: "Mount", type: "select", asText: true, options: () => [
      { value: "", label: "None" }, ...mountsOf(this.data.spriteSheets).map((mount) => ({ value: mount.sheet, label: mount.label })),
      ...this.own.list.filter((art) => art.slot === OWN_MOUNT).map((art) => ({ value: FILE + art.name, label: art.name })),
    ] }, this.view, () => void this.dress());
    this.mountEl?.replaceWith(field);
    this.mountEl = field;
  }

  /** Reads a sheet once. One that cannot be drawn is read again the next time it is asked for. */
  private sheet(url: SpriteUrl): Promise<Sheet> {
    let held = this.sheets.get(url.name);
    if (!held) {
      held = this.readSheet(url).then((sheet) => {
        this.seen.set(url.name, sheet);
        if (sheet.broken) this.sheets.delete(url.name);
        return sheet;
      });
      this.sheets.set(url.name, held);
    }
    return held;
  }

  private async readSheet(url: SpriteUrl): Promise<Sheet> {
    const broken = (why: string): Sheet => ({ template: null, broken: why, flaw: null });
    let template: any;
    try {
      template = await resolveSpriteUrl(url);
    } catch (error) {
      return broken((error as { status?: number }).status === 404 ? "the asset server has no such sheet" : "its frames could not be loaded");
    }
    if (!validateSpriteSheetTemplate(template)) return broken("its frames are not set up right, so the game cannot draw it");
    try {
      const image = await preloadSpriteSheetImage(template.imageSource);
      return { template, broken: null, flaw: pictureProblem(template, image.naturalWidth, image.naturalHeight) };
    } catch {
      return broken("its picture could not be loaded");
    }
  }

  /** Shows the character with what is worn now. A sheet that cannot be drawn is left out, and marked. */
  private async dress(): Promise<void> {
    if (!this.ready) return;
    const turn = ++this.dressed;
    this.renderWorn();
    const artOf = async (url: SpriteUrl, name = url.name): Promise<PieceArt> => ({ sheet: name, ...(await this.sheet(url)) });
    const look: Look = { body: this.data.character?.bodySprite ?? null, head: this.data.character?.headSprite ?? null, worn: {}, pieces: [], mount: { sprite: null, art: null } };
    const pieces = await Promise.all(this.slots.flatMap((slot) => {
      const item = this.itemIn(slot.slot);
      if (!item) return [];
      const url = this.spriteOf(item, slot.sheetSlot);
      return [artOf(url, item.art?.name).then((art) => ({ slot, url, art }))];
    }));
    const { mount } = this.view, base = String(this.data.assetServerUrl ?? ""), ownMount = mount.startsWith(FILE) ? this.own.find(mount.slice(FILE.length)) : undefined;
    const ridden = ownMount ? ownSheet(base, ownMount, OWN_MOUNT) : mount ? sheetUrl(base, mount, MOUNT_FRAMES) : null;
    const mountArt = ridden ? await artOf(ridden, ownMount?.name) : null;
    if (turn !== this.dressed) return;
    for (const { slot, url, art } of pieces) {
      look.pieces.push({ ...art, sheetSlot: slot.sheetSlot });
      if (!art.broken) look.worn[slot.field] = url;
    }
    look.mount = { sprite: mountArt?.broken ? null : ridden, art: mountArt };
    this.renderWorn();
    this.renderList();
    // The items are sent again at every change of any of them: the animations start over only when the character looks different.
    const key = JSON.stringify([look.worn, look.mount.sprite, look.pieces.map((piece) => [piece.sheet, piece.sheetSlot, piece.broken])]);
    if (key === this.shownLook) return;
    this.shownLook = key;
    this.stage.setLook(look);
  }

  // ----------------------------------------------------------------- the list

  private icon(item: any, size: "" | "lg" = ""): HTMLElement {
    if (item.art) return thumb(null, { size, fallback: "image" });
    const missing = itemIcon("missing_icon", this.data);
    return thumb(itemIcon(item.icon, this.data) ?? missing, { size, quality: item.quality, missing, fallback: "box" });
  }

  /** Marks an item whose sheet is not there: as found when it was tried on, else as the asset server lists its sheets. */
  private artTags(item: any, known: Set<string>): HTMLElement[] {
    const name = sheetNameOf(item), seen = this.seen.get(name);
    if (seen ? !!seen.broken : !known.has(name)) return [tag("No art", "warning")];
    return seen?.flaw ? [tag("Broken art", "danger", "alert")] : [];
  }

  private renderList(): void {
    if (!this.listed) return this.shell.setList({ rows: [], loading: true });
    const query = this.shell.query.trim().toLowerCase(), known = sheetNames(this.data.spriteSheets);
    const found = this.items.filter((item) => !query || `${item.name} ${words(item.quality)} ${words(shelfOf(item))}`.toLowerCase().includes(query));
    const isWorn = (item: any) => this.worn.get(item.equipment_slot) === item.name;
    const rowOf = (item: any): ListRow => {
      const level = Number(item.level_requirement) || 0;
      return {
        id: String(item.name), name: String(item.name), note: words(item.quality || "common") + (level > 1 ? ` · Level ${level}` : ""),
        selected: isWorn(item), thumb: this.icon(item), tags: this.artTags(item, known), onOpen: () => this.toggle(item),
      };
    };
    this.shell.setList({
      rows: this.folded.rows(groupItems(found, this.data), { query, rowOf, holds: isWorn }),
      empty: query
        ? { icon: "search", title: "No items match that search", text: "Check the spelling, or search for less of the name." }
        : { title: "Nothing to wear", text: "Items of a slot that is drawn on the character are listed here." },
      foot: "Click an item to put it on, and again to take it off.",
    });
  }

  // ----------------------------------------------------------------- the page

  private buildPage(directions: string[]): void {
    const { main, aside } = this.shell.page("preview", { aside: true });
    const stageCard = card(main, "Animations", "Every animation of the character's sheet, drawn as in the game. Click one to see it larger.");
    stageCard.tools.append(...this.playControls());
    const grid = el("div", "tl-fields ip-controls");
    const fields: Array<[Field, () => void]> = [
      [{ key: "direction", label: "Direction", type: "select", asText: true, options: () => [
        ...directions.map((direction) => ({ value: direction, label: directionWords(direction) })), { value: ALL_DIRECTIONS, label: "All directions" },
      ] }, () => this.showCells()],
      [{ key: "speed", label: "Speed", type: "segmented", asText: true, options: () => SPEEDS.map((speed) => ({ value: speed, label: `${speed}x` })) },
        () => { this.stage.speed = Number(this.view.speed); }],
      [{ key: "zoom", label: "Zoom", type: "segmented", options: () => ZOOMS.map((zoom) => ({ value: zoom, label: `${zoom}x` })) },
        () => this.stage.setZoom(this.view.zoom)],
    ];
    for (const [field, changed] of fields) grid.appendChild(this.fields.renderField(field, this.view, changed));
    this.mountEl = el("div");
    grid.firstElementChild!.after(this.mountEl);
    stageCard.body.append(grid, this.stage.root);

    const ownCard = card(aside, "Your own art", "PNG files that are not in the game. They stay in this window.");
    ownCard.tools.appendChild(button("Add files", () => void this.own.pick(), { icon: "plus", small: true }));
    ownCard.body.appendChild(this.ownEl);
    this.renderMounts();

    const wornCard = card(aside, "Worn", "One item for each slot that is drawn");
    wornCard.tools.appendChild(this.clearBtn);
    wornCard.body.appendChild(this.wornEl);

    this.shell.setState("readonly", "Saves nothing");
    this.stage.setZoom(this.view.zoom);
    this.showCells();
  }

  private showCells(): void {
    this.stage.setCells(cellsFor(this.animations, this.view.direction));
  }

  /** Play or pause, and a step back and forward. The large view has its own set of them. */
  private playControls(): HTMLElement[] {
    const play = button("Pause", () => {
      this.stage.setPlaying(!this.stage.playing);
      this.paintPlaying();
    }, { icon: "pause", small: true });
    const step = (label: string, forward: boolean) => button(label, () => {
      this.stage.step(forward);
      this.paintPlaying();
    }, { small: true });
    this.playButtons.push(play);
    // One icon at first; put right at once for a set made while paused.
    queueMicrotask(() => this.paintPlaying());
    return [step("Previous frame", false), play, step("Next frame", true)];
  }

  private paintPlaying(): void {
    this.playButtons = this.playButtons.filter((btn) => btn.isConnected);
    const { playing } = this.stage;
    for (const btn of this.playButtons) {
      setIcon(btn, playing ? "pause" : "play", 13);
      btn.querySelector("span")!.textContent = playing ? "Pause" : "Play";
    }
  }

  private renderWorn(): void {
    this.wornEl.replaceChildren();
    this.renderOwn();
    if (!this.slots.length) empty(this.wornEl, "box", "No slot is drawn", "The server names no slot whose item is drawn on its wearer.");
    let worn = 0;
    for (const { slot, sheetSlot } of this.slots) {
      const item = this.itemIn(slot), row = el("div", "tl-row"), said = el("div", "tl-row-words");
      if (!item) {
        said.append(el("span", "tl-row-title", words(slot)), el("span", "tl-row-note", "Empty"));
        row.appendChild(said);
        this.wornEl.appendChild(row);
        continue;
      }
      worn++;
      const name = el("span", `tl-row-title${item.art ? "" : " tl-quality-text"}`, item.name), url = this.spriteOf(item, sheetSlot), sheet = item.art?.name ?? url.name, seen = this.seen.get(url.name);
      if (!item.art) name.dataset.quality = qualityOf(item.quality);
      said.append(name, el("span", "tl-row-note", words(slot)));
      const wrong = seen?.broken ?? seen?.flaw;
      if (wrong) said.append(...noteLines([{ level: "problem", text: `${sheet}: ${wrong}` }]));
      const controls = el("div", "tl-row-controls");
      controls.appendChild(iconButton("close", `Take off ${item.name}`, () => this.clear(slot), { size: 15 }));
      row.append(this.icon(item, "lg"), said, controls);
      this.wornEl.appendChild(row);
    }
    this.clearBtn.disabled = worn === 0;
    this.shell.setRecord({ title: worn ? `${count(worn, "item")} worn` : "Nothing worn", note: count(this.animations.length, "animation") });
  }

  /** Says over the page how many of the cells have broken art. */
  private summarize(): void {
    const notes = this.stage.notes, wrong = notes.filter((cell) => cell.some((entry) => entry.level === "problem")).length;
    this.shell.setBanner(wrong === 0 ? null : { tone: "warning", icon: "alert", text: `Art is missing or broken in ${wrong} of the ${count(notes.length, "picture")}. Each one says which sheet.` });
  }

  private openLarge(cell: PreviewCell): void {
    const parts = openDialog(cell.label, { onClose: () => this.stage.setLarge(null) });
    const box = el("div", "tl-animation"), canvas = el("canvas"), frame = el("span", "tl-muted ip-frame");
    box.appendChild(canvas);
    parts.tools.append(...this.playControls(), frame);
    parts.body.append(box, el("div", "ip-notes"));
    parts.body.lastElementChild!.append(...noteLines(this.stage.notesOf(cell.id)));
    this.stage.setLarge({
      id: cell.id, canvas, width: parts.body.clientWidth - 48, height: window.innerHeight * 0.55,
      onFrame: (text) => { frame.textContent = text; },
    });
  }
}

new ItemPreviewBridge();

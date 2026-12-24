import { EditorShell, type ListRow, type RecordState } from "./tooleditor.js";
import { FieldRenderer, setFieldError, type Field } from "./toolfields.js";
import { button, card, count, el, empty, iconButton, memory, note, shown, subcard, tag, thumb, toast } from "./toolkit.js";
import { pictureFits } from "./worldmapdata.js";
import { FoldedList, groupEntries, nameWords, spotOf, type Place as ZonedMap, type Spot, type ListGroup } from "./listgroups.js";

type MapKind = "world" | "dungeon" | "raid" | "interior" | "map";
type Size = "large" | "medium" | "small";
interface Place { name: string; x: number | null; y: number | null; size: Size }
interface Picture { width: number; height: number; version: string }
interface EditorMap { map: string; kind: MapKind; title: string | null; way: { map: string; x: number; y: number } | null; places: Place[]; zones: boolean; picture: Picture | null; size: { width: number; height: number } | null }
interface EditorData {
  here: string; maps: EditorMap[]; worlds: ZonedMap[];
  coordinateMax: number; nameMax: number; pictureMax: number; ready: boolean; assetServer: string;
}
/** A picture chosen but not saved: the file's bytes (base64) and where the page shows it from. */
interface Chosen { data: string; url: string; width: number; height: number; name: string }

const lower = (s: unknown): string => String(s ?? "").toLowerCase();
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const SIZES: Array<{ value: Size; label: string }> = [
  { value: "large", label: "Large: named from far out" },
  { value: "medium", label: "Medium: named closer" },
  { value: "small", label: "Small: named close up" },
];
const KINDS: Array<{ id: MapKind; name: string }> = [
  { id: "dungeon", name: "Dungeons" }, { id: "raid", name: "Raids" }, { id: "interior", name: "Buildings" }, { id: "map", name: "Other maps" }, { id: "world", name: "Worlds" },
];
/** The worlds head the list; a map no warp or portal leads to ends it. */
const WORLDS: Spot = { id: "worlds", name: "Worlds", note: "", order: -1, flat: true, open: true };
const NO_WAY_IN: Spot = { id: "none", name: "No way in", note: "", order: 5 };
const SIZE_WORDS: Record<Size, string> = { large: "Large", medium: "Medium", small: "Small" };
const PICTURE_TYPES = ["image/png", "image/jpeg", "image/webp"];
/** How long a save may take: a picture of some megabytes goes with it. */
const SAVE_MS = 60_000;

class WorldMapEditorBridge {
  private data: EditorData = { here: "", maps: [], worlds: [], coordinateMax: 1_000_000, nameMax: 64, pictureMax: 0, ready: true, assetServer: "" };
  private ready = false;
  private draft: EditorMap | null = null;
  /** The picture as it will be saved: undefined unchanged, null taken away. */
  private chosen: Chosen | null | undefined = undefined;
  private opened = 0;
  private dirty = false;
  private refused = false;
  private picked: number | null = null;
  private fieldErrors: Record<string, string> = {};
  private otherProblems: string[] = [];
  private saving = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private view: HTMLElement | null = null;

  /** Where each map is listed: the zone the way into it is in. Worked out once for each answer of the server. */
  private spots = new Map<string, Spot>();
  private folded = new FoldedList<EditorMap>(() => this.renderList());

  private shell = new EditorShell({
    tool: "World Map Editor", noun: "map", icon: "map",
    // Every map is here: a search only narrows the list, at every key.
    onSearch: () => this.renderList(),
    liveSearch: true,
    onSave: () => this.save(),
  });
  private fields = new FieldRenderer({ rerender: () => this.renderForm() });

  constructor() {
    this.shell.waiting(() => this.askForList());
    this.shell.connect((msg) => this.onMessage(msg));
  }

  private askForList(): void {
    this.shell.send({ type: "request", packet: "WORLD_MAP_EDITOR_LIST", data: {} });
  }

  private onMessage(msg: any): void {
    switch (msg.type) {
      case "data":
        this.adopt(msg.data);
        this.renderList();
        this.renderForm();
        break;
      case "result":
        this.onResult(msg);
        break;
      case "updated":
        toast(`${shown(msg.by)} changed a world map. The list shows them as they are now.`);
        this.askForList();
        break;
      case "standing": {
        const d = this.draft;
        if (d && lower(d.map) === lower(String(msg.map).replace(".json", ""))) this.addPlace(Number(msg.x), Number(msg.y));
        break;
      }
    }
  }

  private adopt(data: any, follow = true): void {
    if (!data || typeof data !== "object") return;
    this.data = { ...this.data, ...data };
    if (!Array.isArray(this.data.maps)) this.data.maps = [];
    if (!Array.isArray(this.data.worlds)) this.data.worlds = [];
    const worlds = new Map(this.data.worlds.map((w) => [w.map, w]));
    this.spots = new Map(this.data.maps.map((m) => [m.map, m.kind === "world" ? WORLDS : m.way ? spotOf(m.way.map, m.way.x, m.way.y, worlds.get(m.way.map)) : NO_WAY_IN]));
    // The list opens on the map the admin is on.
    if (!this.ready) this.folded.show(this.grouped(this.data.maps), (m) => this.isHere(m.map));
    this.ready = true;
    this.shell.arrived();
    this.shell.setCount(this.data.maps.length);
    if (!follow || !this.draft || this.dirty || this.saving) return;
    const now = this.find(this.draft.map);
    this.draft = now ? clone(now) : null;
    if (this.picked !== null && this.picked >= (now?.places.length ?? 0)) this.picked = null;
  }

  private onResult(msg: any): void {
    if (!this.saving) {
      if (msg.data) this.adopt(msg.data);
      if (!msg.ok) {
        const lines = msg.errors?.length ? msg.errors : ["The server refused that."];
        if (!this.ready) this.shell.refused(lines, () => this.askForList());
        else toast(lines.join("\n"), "error");
      }
      this.renderList();
      if (this.ready) this.renderForm();
      return;
    }
    this.endSave();
    if (msg.ok) {
      this.dirty = false;
      this.refused = false;
      this.clearProblems();
      this.choose(undefined);
      this.adopt(msg.data);
      toast([`Saved the world map of ${msg.name ?? "the map"}.`, ...(msg.notes ?? [])].join("\n"));
    } else {
      this.adopt(msg.data, false);
      this.refused = true;
      this.fieldErrors = msg.fields && typeof msg.fields === "object" ? msg.fields : {};
      this.openFirstWrong();
      this.otherProblems = msg.errors?.length ? msg.errors : ["The server refused the save."];
    }
    this.renderList();
    this.renderForm();
  }

  // ------------------------------------------------------------------ rules

  private find(map: string): EditorMap | undefined {
    return this.data.maps.find((m) => lower(m.map) === lower(map));
  }

  private isHere(map: string): boolean {
    return lower(map) === lower(this.data.here);
  }

  /** The server's checks, run here first. The server runs them again and is the one that counts. */
  private validate(): Record<string, string> {
    const errors: Record<string, string> = {}, most = this.data.coordinateMax;
    this.draft!.places.forEach((place, i) => {
      const name = place.name.trim();
      if (!name) errors[`places.${i}.name`] = "Give the place a name.";
      else if (name.length > this.data.nameMax) errors[`places.${i}.name`] = `A name is at most ${this.data.nameMax} characters.`;
      for (const axis of ["x", "y"] as const) {
        const value = place[axis];
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > most) errors[`places.${i}.${axis}`] = `${axis.toUpperCase()} must be a whole number from 0 to ${most}.`;
      }
    });
    return errors;
  }

  private openFirstWrong(): void {
    const first = Object.keys(this.fieldErrors).map((path) => /^places\.(\d+)/.exec(path)?.[1]).find((at) => at !== undefined);
    if (first !== undefined) this.picked = Number(first);
  }

  private problemLines(): string[] {
    const wrong = new Set(Object.keys(this.fieldErrors).map((path) => /^places\.\d+/.exec(path)?.[0] ?? path));
    return wrong.size > 0 ? [`${count(wrong.size, "place needs", "places need")} fixing.`] : this.otherProblems;
  }

  private clearProblems(): void {
    this.fieldErrors = {};
    this.otherProblems = [];
    this.shell.setProblems([]);
  }

  // ---------------------------------------------------------------- picture

  private choose(next: Chosen | null | undefined): void {
    if (this.chosen) URL.revokeObjectURL(this.chosen.url);
    this.chosen = next;
  }

  /** The picture as the draft has it, or null when the map's own tiles are drawn. */
  private pictureNow(): { width: number; height: number } | null {
    return this.chosen === undefined ? this.draft?.picture ?? null : this.chosen;
  }

  private imageUrl(): string {
    const d = this.draft!, name = encodeURIComponent(d.map);
    if (this.chosen) return this.chosen.url;
    if (this.chosen === undefined && d.picture) return `${this.data.assetServer}/worldmap-picture?name=${name}&v=${encodeURIComponent(d.picture.version)}`;
    return `${this.data.assetServer}/worldmap?name=${name}`;
  }

  private pickFile(): void {
    const input = el("input");
    input.type = "file";
    input.accept = PICTURE_TYPES.join(",");
    input.addEventListener("change", () => { const file = input.files?.[0]; if (file) void this.takeFile(file); });
    input.click();
  }

  /** Reads a picture file and shows it. It is sent with Save. */
  private async takeFile(file: File): Promise<void> {
    const draft = this.draft;
    if (!draft || this.saving) return;
    if (!PICTURE_TYPES.includes(file.type)) return toast("The picture must be a PNG, JPEG or WebP file.", "error");
    if (this.data.pictureMax > 0 && file.size > this.data.pictureMax) {
      return toast(`The picture is ${memory(file.size / 1048576)}, and the server takes at most ${memory(this.data.pictureMax / 1048576)}. Save it smaller, or as WebP.`, "error");
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      if (this.draft !== draft) return URL.revokeObjectURL(url);
      this.choose({ data, url, width: image.naturalWidth, height: image.naturalHeight, name: file.name });
      this.changed();
    } catch {
      URL.revokeObjectURL(url);
      toast(`${file.name} could not be read as a picture.`, "error");
    }
  }

  // ------------------------------------------------------------------ render

  private noteOf(m: EditorMap): string {
    const places = m.places.length === 0 ? "no places" : count(m.places.length, "place");
    // a map shown by another name says which map it is
    return [m.title ? m.map : "", m.picture ? "own picture" : "", places].filter(Boolean).join(" · ");
  }

  private renderList(): void {
    if (!this.ready) return;
    const query = lower(this.shell.query).trim();
    const found = this.data.maps.filter((m) => !query || this.haystack(m).includes(query));
    const isOpen = (m: EditorMap) => lower(m.map) === lower(this.draft?.map);
    const rowOf = (m: EditorMap): ListRow => ({
      id: m.map, name: m.title || nameWords(m.map), note: this.noteOf(m), selected: isOpen(m),
      thumb: thumb(null, { fallback: "map" }), tags: this.isHere(m.map) ? [tag("You are here", "you", "pin")] : [],
      onOpen: () => void this.select(m.map),
    });
    this.shell.setList({
      rows: this.folded.rows(this.grouped(found), { query, rowOf, holds: isOpen }),
      empty: query
        ? { icon: "search", title: "No maps match that search", text: "Check the spelling, or search for less of the name." }
        : { title: "No map", text: "The server has no maps." },
      foot: query && found.length > 0 && found.length < this.data.maps.length ? `${found.length.toLocaleString()} of ${count(this.data.maps.length, "map")} match` : "",
    });
  }

  private grouped(maps: EditorMap[]): ListGroup<EditorMap>[] {
    return groupEntries(maps, (m) => [this.spots.get(m.map) ?? NO_WAY_IN], (m) => [m.kind], KINDS);
  }

  /** What a search looks through: a map's names, the zone it is in, and the places on it. */
  private haystack(m: EditorMap): string {
    return lower([m.map, nameWords(m.map), m.title ?? "", this.spots.get(m.map)?.name ?? "", ...m.places.map((p) => p.name)].join(" "));
  }

  private chrome(): void {
    const d = this.draft, { shell } = this;
    shell.setBanner(this.data.ready ? null : { tone: "danger", icon: "alert", text: "The map_places table could not be made when the game server started, so nothing can be saved. The server log says why." });
    if (!d) {
      shell.setRecord(null);
      shell.setState(null);
      shell.setActions({ open: false, busy: this.saving ? "other" : null });
      return;
    }
    shell.setRecord({ title: d.title || nameWords(d.map), note: this.isHere(d.map) ? "World map · the map you are on" : "World map", thumb: thumb(null, { size: "lg", fallback: "map" }) });
    const state: RecordState = this.saving ? "saving" : this.refused ? "error" : this.dirty ? "unsaved" : "saved";
    shell.setState(state);
    shell.setActions({ open: true, dirty: this.dirty, busy: this.saving ? "save" : null, canSave: this.data.ready });
  }

  private renderForm(): void {
    this.chrome();
    this.view = null;
    if (!this.ready) return;
    const d = this.draft;
    if (!d) {
      const first = this.data.maps.find((m) => this.isHere(m.map)) ?? this.data.maps[0];
      const box = this.shell.idle("Pick a map from the list on the left, or search for one by its name, its zone or a place on it.", null);
      if (first) box.appendChild(button(`Open ${first.title || nameWords(first.map)}`, () => void this.select(first.map), { icon: "map", kind: "primary" }));
      return;
    }
    this.shell.setProblems(this.problemLines(), false);
    const { main, aside } = this.shell.page(`${this.opened}`, { aside: true });
    this.renderPicture(main);
    this.renderPlaces(aside);
  }

  private renderPicture(main: HTMLElement): void {
    const d = this.draft!, picture = this.pictureNow();
    const { body, tools } = card(main, "Picture", picture ? "Your own picture, drawn over the whole map" : "Drawn from the map's own tiles. Upload a picture to use it instead.");
    if (picture) {
      tools.append(iconButton("trash", "Take the picture away and draw the map's own tiles", () => {
        this.choose(d.picture ? null : undefined);
        this.changed();
      }, { danger: true, size: 15 }));
    }
    const view = el("div", "tl-mapview");
    const size = d.size ?? picture;
    if (size) view.style.aspectRatio = `${size.width} / ${size.height}`;
    const image = el("img");
    image.alt = `The world map of ${d.map}`;
    image.draggable = false;
    image.addEventListener("error", () => { image.hidden = true; });
    image.src = this.imageUrl();
    view.appendChild(image);
    body.appendChild(view);
    if (d.size) {
      this.view = view;
      d.places.forEach((_place, index) => view.appendChild(this.mark(index)));
      body.appendChild(el("p", "tl-field-hint", "Drag a place to move it, or drop a picture here to use it."));
    }
    view.addEventListener("dragover", (e) => { e.preventDefault(); view.classList.add("is-over"); });
    view.addEventListener("dragleave", () => view.classList.remove("is-over"));
    view.addEventListener("drop", (e) => {
      e.preventDefault();
      view.classList.remove("is-over");
      const file = e.dataTransfer?.files[0];
      if (file) void this.takeFile(file);
    });

    const upload = button(picture ? "Upload another picture" : "Upload a picture", () => this.pickFile(), { icon: "plus", add: true });
    body.appendChild(upload);
    if (this.chosen) body.appendChild(el("p", "tl-field-hint", `${this.chosen.name}, ${this.chosen.width} x ${this.chosen.height} px. Players see it once you save.`));
    body.appendChild(this.fields.renderField({ key: "zones", label: "Draw zone names and borders", type: "switch", path: "zones", hint: "Turn it off for a picture that has its own names and borders." }, d, () => this.touched(), {}));
    if (picture && d.size && !pictureFits(picture, d.size)) {
      body.appendChild(note(`The picture is ${picture.width} x ${picture.height} px, another shape than the map (${d.size.width} x ${d.size.height}), so it is stretched to fit and places on it will look moved. Crop it to the map's shape.`, "warning", "alert"));
    }
  }

  /** A place on the picture: clicked it opens beside, dragged it moves. */
  private mark(index: number): HTMLElement {
    const d = this.draft!, place = d.places[index], size = d.size!;
    const dot = el("button", `tl-mapview-place is-${place.size}${index === this.picked ? " is-picked" : ""}`);
    dot.type = "button";
    dot.title = place.name || "No name yet";
    dot.setAttribute("aria-label", dot.title);
    const put = () => {
      dot.style.left = `${(Number(place.x) / size.width) * 100}%`;
      dot.style.top = `${(Number(place.y) / size.height) * 100}%`;
    };
    put();
    dot.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !this.view) return;
      const box = this.view.getBoundingClientRect(), from = { x: e.clientX, y: e.clientY };
      let moved = false;
      dot.setPointerCapture(e.pointerId);
      const move = (at: PointerEvent) => {
        if (!moved && Math.hypot(at.clientX - from.x, at.clientY - from.y) < 4) return;
        moved = true;
        place.x = Math.round(Math.min(1, Math.max(0, (at.clientX - box.left) / box.width)) * size.width);
        place.y = Math.round(Math.min(1, Math.max(0, (at.clientY - box.top) / box.height)) * size.height);
        put();
      };
      const done = () => {
        dot.removeEventListener("pointermove", move);
        this.picked = index;
        if (moved) this.changed();
        else {
          this.renderForm();
          this.shell.reveal(`[data-place="${index}"]`);
        }
      };
      dot.addEventListener("pointermove", move);
      dot.addEventListener("pointerup", done, { once: true });
      dot.addEventListener("pointercancel", done, { once: true });
    });
    return dot;
  }

  private renderPlaces(parent: HTMLElement): void {
    const d = this.draft!;
    const { body } = card(parent, "Places", "The names on the map");
    body.appendChild(button("Add place", () => {
      // beside the admin when they are on this map, else in its middle
      if (this.isHere(d.map)) this.shell.send({ type: "whereAmI" });
      else this.addPlace(Math.round((d.size?.width ?? 0) / 2), Math.round((d.size?.height ?? 0) / 2));
    }, { icon: "plus", add: true }));
    if (this.isHere(d.map)) body.appendChild(el("p", "tl-field-hint", "It is added where you stand."));
    if (d.places.length === 0) empty(body, "pin", "No places", "The map shows no names of its own yet.");

    const list = el("div", "tl-subcards");
    body.appendChild(list);
    d.places.forEach((place, index) => {
      const at = `places.${index}`, open = index === this.picked;
      const part = subcard({
        title: place.name || "No name yet", lead: SIZE_WORDS[place.size], open,
        wrong: Object.keys(this.fieldErrors).some((path) => path.startsWith(`${at}.`)),
        onToggle: () => { this.picked = open ? null : index; this.renderForm(); },
      });
      part.root.dataset.place = String(index);
      part.tools.append(iconButton("trash", `Remove ${place.name || "this place"}`, () => {
        d.places.splice(index, 1);
        this.picked = null;
        // positions changed, so the problems reported by position no longer line up
        this.fieldErrors = {};
        this.changed();
      }, { danger: true, size: 15 }));
      if (open) {
        const grid = el("div", "tl-fields tl-fields-2");
        grid.append(
          this.field({ key: "name", label: "Name", type: "text", maxLength: this.data.nameMax, wide: true }, at, place),
          this.field({ key: "size", label: "Size", type: "select", options: () => SIZES, wide: true, rerender: true }, at, place),
          this.field({ key: "x", label: "X", type: "number", min: 0, max: this.data.coordinateMax, step: 1, unit: "px" }, at, place),
          this.field({ key: "y", label: "Y", type: "number", min: 0, max: this.data.coordinateMax, step: 1, unit: "px" }, at, place),
        );
        part.body.appendChild(grid);
      }
      list.appendChild(part.root);
    });
  }

  private field(field: Field, at: string, target: Place): HTMLElement {
    const path = `${at}.${field.key}`;
    const wrap = this.fields.renderField({ ...field, path }, target, () => {
      if (this.fieldErrors[path]) {
        delete this.fieldErrors[path];
        setFieldError(wrap, null);
      }
      this.touched();
      // the dot on the picture follows what is typed
      const index = Number(at.split(".")[1]);
      this.view?.querySelectorAll(".tl-mapview-place")[index]?.replaceWith(this.mark(index));
    }, { error: this.fieldErrors[path] });
    return wrap;
  }

  /** A field changed: what is around the form follows, the form itself is left alone. */
  private touched(): void {
    this.dirty = true;
    this.refused = false;
    this.shell.setProblems(this.problemLines(), false);
    this.chrome();
    this.renderList();
  }

  private addPlace(x: number, y: number): void {
    if (!this.draft) return;
    this.draft.places.push({ name: "", x, y, size: "medium" });
    this.picked = this.draft.places.length - 1;
    this.changed();
    this.shell.reveal(`[data-place="${this.picked}"]`);
  }

  private changed(): void {
    this.dirty = true;
    this.refused = false;
    this.otherProblems = [];
    this.renderList();
    this.renderForm();
  }

  // ----------------------------------------------------------------- actions

  private async select(map: string): Promise<void> {
    if (lower(map) === lower(this.draft?.map) || this.saving) return;
    if (this.dirty && this.draft && !(await this.shell.discard(this.draft.map))) return;
    const record = this.find(map);
    if (!record) return;
    this.choose(undefined);
    this.draft = clone(record);
    this.dirty = false;
    this.refused = false;
    this.picked = null;
    this.clearProblems();
    this.opened++;
    this.renderList();
    this.renderForm();
  }

  private save(): void {
    const d = this.draft;
    if (!d || this.saving) return;
    this.otherProblems = [];
    this.fieldErrors = this.validate();
    if (Object.keys(this.fieldErrors).length > 0) {
      this.refused = true;
      this.openFirstWrong();
      this.renderForm();
      return;
    }
    this.saving = true;
    this.saveTimer = setTimeout(() => {
      this.endSave();
      this.refused = true;
      this.chrome();
      toast("The server did not answer in time, so nothing was confirmed.", "error");
      this.askForList();
    }, SAVE_MS);
    this.shell.send({
      type: "request", packet: "WORLD_MAP_EDITOR_SAVE",
      data: { map: d.map, places: d.places, zones: d.zones, ...(this.chosen === undefined ? {} : { picture: this.chosen?.data ?? null }) },
    });
    this.chrome();
  }

  private endSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.saving = false;
  }
}

new WorldMapEditorBridge();

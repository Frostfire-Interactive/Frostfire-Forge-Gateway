import { sendRequest, cachedPlayerId } from "./socket.js";
import Cache from "./cache.js";
import { sentStations, setCraftStations } from "./crafting.js";
import { PLAYER_FEET } from "./depthorder.js";
import { setGatherPreview } from "./gathering.js";
import { stationsToDraw, withPictures } from "./professioneditorrules.js";
import { config } from "../web/global.js";

// The game's side of the profession editor: it opens the editor's window (professioneditorbridge.ts), carries its packets to
// and from the server, says where the admin stands so a station or a gathering area can be put there, and draws what the
// editor has open on the map the admin is on: its stations, and the nodes a gathering area would have.

const cache = Cache.getInstance();

/** The editor opens against the right edge of the screen, so the game stays in view, as the mailbox editor does. */
const EDITOR_WIDTH = 1040;
const EDITOR_HEIGHT = 760;

interface Spot { x: number; y: number; station: string }

const mapName = (map: unknown) => String(map ?? "").replace(".json", "").toLowerCase();
const here = () => String((window as any).mapData?.name ?? "");

class ProfessionEditor {
  public isActive = false;

  private editorWindow: Window | null = null;
  private bridgeReady = false;
  private queue: any[] = [];
  private closeWatcher: ReturnType<typeof setInterval> | null = null;
  private lastData: any = null;
  /** The map the admin was on when the records were last asked for: on another one they are asked for again. */
  private lastMap = "";
  /** The gathering area a preview was asked for: drawn with its nodes once they come. */
  private areaAsked: { x: number; y: number; radius: number; size: number; icon: string | null } | null = null;
  /** The stations the editor has open (the map the admin is on), and the picked one: drawn in the game. */
  private preview: { map: string; stations: Spot[]; picked: number | null } | null = null;
  /** The stations of the map the admin is on, as the server last sent them (CRAFT_STATIONS). */
  private held: { map: string; stations: Spot[]; kinds: any[]; range: number } | null = null;

  constructor() {
    window.addEventListener("message", (e) => this.onBridgeMessage(e));
    window.addEventListener("pagehide", () => {
      try {
        if (this.editorWindow && !this.editorWindow.closed) this.editorWindow.close();
      } catch {
        // Window already gone.
      }
    });
    (window as any).professionEditorMark = (spot: unknown) => this.markOf(spot);
    (window as any).professionEditorRefresh = (data: any) => this.onStations(data);
    (window as any).professionEditorAsk = () => this.isActive && this.ask();
  }

  private ask(): void {
    sendRequest({ type: "PROFESSION_EDITOR_LIST", data: null });
  }

  toggle(): void {
    if (this.isActive) this.close();
    else this.open();
  }

  /** Opens it, or brings it to the front: another editor asks for it. */
  show(): void {
    if (this.isActive) this.editorWindow?.focus();
    else this.open();
  }

  private open(): void {
    this.isActive = true;
    this.held ??= sentStations();
    const url = window.location.origin + "/profession-editor";
    const area = window.screen as Screen & { availLeft?: number; availTop?: number };
    const width = Math.min(EDITOR_WIDTH, area.availWidth - 40);
    const height = Math.min(EDITOR_HEIGHT, area.availHeight - 80);
    const left = (area.availLeft ?? 0) + Math.max(0, area.availWidth - width - 24);
    const top = (area.availTop ?? 0) + Math.max(0, Math.round((area.availHeight - height) / 2));
    this.editorWindow = window.open(url, "ProfessionEditor", `width=${width},height=${height},left=${left},top=${top},location=no,toolbar=no,menubar=no,status=no`);
    if (!this.editorWindow) {
      this.isActive = false;
      return;
    }
    this.bridgeReady = false;
    this.lastData = null;
    this.lastMap = here();
    this.ask();
    this.closeWatcher = setInterval(() => {
      if (this.editorWindow?.closed) this.close();
      else if (here() !== this.lastMap) this.onOtherMap();
    }, 500);
  }

  /** The editor says which map the admin is on, and has its stations to place: asked for again on another one. */
  private onOtherMap(): void {
    this.lastMap = here();
    this.clearAreaPreview();
    this.ask();
  }

  close(): void {
    this.isActive = false;
    if (this.closeWatcher) {
      clearInterval(this.closeWatcher);
      this.closeWatcher = null;
    }
    try {
      this.editorWindow?.close();
    } catch {
      // Window already gone.
    }
    this.editorWindow = null;
    this.bridgeReady = false;
    this.queue = [];
    this.showPreview(null);
    this.clearAreaPreview();
  }

  private toEditor(msg: any): void {
    if (!this.editorWindow || this.editorWindow.closed) return;
    if (!this.bridgeReady) {
      this.queue.push(msg);
      return;
    }
    this.editorWindow.postMessage(msg, "*");
  }

  // -------------------------------------------------------- server messages

  onData(data: any): void {
    this.lastData = data && withPictures(data, config.ASSET_SERVER_URL);
    this.toEditor({ type: "data", data: this.lastData });
  }

  onResult(data: any): void {
    // Every answer to a change carries the recipes and stations as they then stand.
    const now = data?.data && withPictures(data.data, config.ASSET_SERVER_URL);
    if (now) this.lastData = now;
    this.toEditor({ type: "result", ...data, data: now });
  }

  onAreaPreview(data: any): void {
    // hidden again, or another area opened, before the answer came
    if (!this.areaAsked || !Array.isArray(data?.spots)) return;
    setGatherPreview({ map: mapName(here()), ...this.areaAsked, spots: data.spots });
    this.toEditor({ type: "preview", count: data.spots.length, note: data.note ?? null });
  }

  private clearAreaPreview(): void {
    this.areaAsked = null;
    setGatherPreview(null);
  }

  onUpdated(data: any): void {
    this.toEditor({ type: "updated", by: data?.by ?? "someone" });
  }

  /** The stations of the map the admin is on were sent (CRAFT_STATIONS): another map, or a change. */
  private onStations(data: any): void {
    if (!data || !Array.isArray(data.stations)) return;
    this.held = { map: String(data.map), stations: data.stations, kinds: Array.isArray(data.kinds) ? data.kinds : [], range: Number(data.range) || 0 };
    if (this.isActive) this.showPreview(this.preview);
  }

  private onBridgeMessage(event: MessageEvent): void {
    const msg = event.data;
    if (!msg?.type) return;
    if (!this.editorWindow || event.source !== this.editorWindow) return;
    switch (msg.type) {
      case "bridgeReady":
        this.bridgeReady = true;
        if (this.lastData) this.editorWindow?.postMessage({ type: "data", data: this.lastData }, "*");
        for (const queued of this.queue.splice(0)) {
          if (queued.type !== "data") this.editorWindow?.postMessage(queued, "*");
        }
        break;
      case "request":
        if (typeof msg.packet === "string" && msg.packet.startsWith("PROFESSION_EDITOR_")) {
          if (msg.packet === "PROFESSION_EDITOR_PREVIEW_AREA") {
            const d = msg.data ?? {};
            this.areaAsked = { x: Number(d.x), y: Number(d.y), radius: Number(d.radius), size: Number(d.size), icon: typeof msg.icon === "string" ? msg.icon : null };
          }
          sendRequest({ type: msg.packet, data: msg.data && typeof msg.data === "object" ? msg.data : null });
        }
        break;
      case "preview":
        this.showPreview(msg.map ? { map: String(msg.map), stations: Array.isArray(msg.stations) ? msg.stations : [], picked: Number.isInteger(msg.picked) ? msg.picked : null } : null);
        break;
      case "clearPreview":
        this.clearAreaPreview();
        break;
      case "whereAmI": {
        // where a station or a gathering area is put: the admin's position and how far below it their feet are
        const me: any = Array.from(cache.players as Iterable<any>).find((p: any) => p.id === cachedPlayerId);
        const x = Number(me?.position?.x ?? me?.renderPosition?.x);
        const y = Number(me?.position?.y ?? me?.renderPosition?.y);
        if (Number.isFinite(x) && Number.isFinite(y)) this.toEditor({ type: "standing", map: here().replace(".json", ""), x, y, feet: PLAYER_FEET, purpose: msg.purpose, index: msg.index });
        break;
      }
      case "editorClosed":
        this.close();
        break;
    }
  }

  // --------------------------------------------------------------- the world

  /** Draws the stations of the map the admin is on: as the editor has them while it has that map open, else as the server holds them. */
  private showPreview(preview: { map: string; stations: Spot[]; picked: number | null } | null): void {
    this.preview = preview;
    const drawn = stationsToDraw(this.held, preview, here());
    if (drawn) setCraftStations(drawn);
  }

  /** How a station is drawn while the editor is open: in a frame, the picked one in gold. */
  private markOf(spot: unknown): "on" | "picked" | null {
    if (!this.isActive) return null;
    const drawn: unknown[] = (window as any).craftStationsHere?.(here()) ?? [];
    const index = drawn.indexOf(spot);
    return this.preview && mapName(this.preview.map) === mapName(here()) && index === this.preview.picked ? "picked" : "on";
  }
}

const professionEditor = new ProfessionEditor();
export default professionEditor;

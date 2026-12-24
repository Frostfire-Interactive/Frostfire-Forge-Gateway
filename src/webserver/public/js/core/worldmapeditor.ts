import { sendRequest, cachedPlayerId } from "./socket.js";
import Cache from "./cache.js";
import { PLAYER_FEET } from "./depthorder.js";

const cache = Cache.getInstance();

const EDITOR_WIDTH = 1180;
const EDITOR_HEIGHT = 820;

const here = () => String((window as any).mapData?.name ?? "");

/** The game window's side of the world map editor (/worldmap): it opens the popup and carries its packets. */
class WorldMapEditor {
  public isActive = false;

  private editorWindow: Window | null = null;
  private bridgeReady = false;
  private queue: any[] = [];
  private closeWatcher: ReturnType<typeof setInterval> | null = null;
  private lastData: any = null;

  constructor() {
    window.addEventListener("message", (e) => this.onBridgeMessage(e));
    window.addEventListener("pagehide", () => {
      try {
        if (this.editorWindow && !this.editorWindow.closed) this.editorWindow.close();
      } catch {
        // Window already gone.
      }
    });
  }

  toggle(): void {
    if (this.isActive) this.close();
    else this.open();
  }

  private open(): void {
    const area = window.screen as Screen & { availLeft?: number; availTop?: number };
    const width = Math.min(EDITOR_WIDTH, area.availWidth - 40);
    const height = Math.min(EDITOR_HEIGHT, area.availHeight - 80);
    const left = (area.availLeft ?? 0) + Math.max(0, Math.round((area.availWidth - width) / 2));
    const top = (area.availTop ?? 0) + Math.max(0, Math.round((area.availHeight - height) / 2));
    this.editorWindow = window.open(window.location.origin + "/world-map-editor", "WorldMapEditor", `width=${width},height=${height},left=${left},top=${top},location=no,toolbar=no,menubar=no,status=no`);
    if (!this.editorWindow) return;
    this.isActive = true;
    this.bridgeReady = false;
    this.lastData = null;
    sendRequest({ type: "WORLD_MAP_EDITOR_LIST", data: {} });
    this.closeWatcher = setInterval(() => {
      if (this.editorWindow?.closed) this.close();
    }, 500);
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
  }

  private toEditor(msg: any): void {
    if (!this.editorWindow || this.editorWindow.closed) return;
    if (!this.bridgeReady) {
      this.queue.push(msg);
      return;
    }
    this.editorWindow.postMessage(msg, window.location.origin);
  }

  /** The popup draws the pictures itself, from the asset server the game was told of. */
  private withServer(data: any): any {
    return data && typeof data === "object" ? { ...data, assetServer: (window as any).__assetServerUrl || "" } : data;
  }

  onData(data: any): void {
    this.lastData = this.withServer(data);
    this.toEditor({ type: "data", data: this.lastData });
  }

  onResult(data: any): void {
    // Every answer to a change carries the maps as they then stand.
    if (data?.data) this.lastData = this.withServer(data.data);
    this.toEditor({ type: "result", ...data, data: this.withServer(data?.data) });
  }

  onUpdated(data: any): void {
    this.toEditor({ type: "updated", by: data?.by ?? "someone" });
  }

  private onBridgeMessage(event: MessageEvent): void {
    const msg = event.data;
    if (!msg?.type || !this.editorWindow || event.source !== this.editorWindow) return;
    switch (msg.type) {
      case "bridgeReady":
        this.bridgeReady = true;
        // What was sent before the popup could listen: the newest list stands for all of it, the rest follows.
        if (this.lastData) this.toEditor({ type: "data", data: this.lastData });
        for (const queued of this.queue.splice(0)) if (queued.type !== "data") this.toEditor(queued);
        break;
      case "request":
        if (typeof msg.packet === "string" && msg.packet.startsWith("WORLD_MAP_EDITOR_")) {
          sendRequest({ type: msg.packet, data: msg.data && typeof msg.data === "object" ? msg.data : {} });
        }
        break;
      case "whereAmI": {
        const me: any = Array.from(cache.players as Iterable<any>).find((p: any) => p.id === cachedPlayerId);
        const x = Number(me?.position?.x), y = Number(me?.position?.y);
        if (Number.isFinite(x) && Number.isFinite(y)) this.toEditor({ type: "standing", map: here(), x: Math.round(x), y: Math.round(y + PLAYER_FEET) });
        break;
      }
      case "editorClosed":
        this.close();
        break;
    }
  }
}

const worldMapEditor = new WorldMapEditor();
export default worldMapEditor;

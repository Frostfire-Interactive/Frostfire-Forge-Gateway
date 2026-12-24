import { config } from "../web/global.js";
import { withAssetUrls } from "./itemeditor.js";
import { ownCharacter } from "./preview.js";
import { sendRequest } from "./socket.js";

// The game window's side of the item preview (itempreviewbridge.ts): opens its window and passes the server's answers on.

const PREVIEW_WIDTH = 1440;
const PREVIEW_HEIGHT = 900;
/** The only packets the preview may send: it reads the items, and saves nothing. */
const ASKED = new Set(["ITEM_EDITOR_LIST", "ITEM_EDITOR_SEARCH"]);

class ItemPreview {
  public isActive = false;

  private previewWindow: Window | null = null;
  private bridgeReady = false;
  private queue: any[] = [];
  private closeWatcher: ReturnType<typeof setInterval> | null = null;

  constructor() {
    window.addEventListener("message", (e) => this.onBridgeMessage(e));
    window.addEventListener("pagehide", () => this.close());
  }

  toggle(): void {
    if (this.isActive) this.close();
    else this.open();
  }

  private open(): void {
    // As large as it wants, no larger than the screen, in the middle of it.
    const area = window.screen as Screen & { availLeft?: number; availTop?: number };
    const width = Math.min(PREVIEW_WIDTH, area.availWidth - 40);
    const height = Math.min(PREVIEW_HEIGHT, area.availHeight - 80);
    const left = (area.availLeft ?? 0) + Math.max(0, Math.round((area.availWidth - width) / 2));
    const top = (area.availTop ?? 0) + Math.max(0, Math.round((area.availHeight - height) / 2));
    this.previewWindow = window.open(window.location.origin + "/item-preview", "ItemPreview", `width=${width},height=${height},left=${left},top=${top},location=no,toolbar=no,menubar=no,status=no`);
    if (!this.previewWindow) return;
    this.isActive = true;
    this.bridgeReady = false;
    sendRequest({ type: "ITEM_EDITOR_LIST", data: null });
    this.closeWatcher = setInterval(() => {
      if (this.previewWindow?.closed) this.close();
    }, 500);
  }

  close(): void {
    this.isActive = false;
    if (this.closeWatcher) {
      clearInterval(this.closeWatcher);
      this.closeWatcher = null;
    }
    try {
      this.previewWindow?.close();
    } catch {
      // Window already gone.
    }
    this.previewWindow = null;
    this.bridgeReady = false;
    this.queue = [];
  }

  private toPreview(msg: any): void {
    if (!this.previewWindow || this.previewWindow.closed) return;
    if (!this.bridgeReady) {
      this.queue.push(msg);
      return;
    }
    this.previewWindow.postMessage(msg, "*");
  }

  // -------------------------------------------------------- server messages

  onData(data: any): void {
    if (this.isActive) this.toPreview({ type: "data", data: { ...withAssetUrls(data), assetServerUrl: config.ASSET_SERVER_URL, character: ownCharacter() } });
  }

  onResults(data: any): void {
    if (this.isActive) this.toPreview({ type: "results", data: withAssetUrls(data) });
  }

  onUpdated(data: any): void {
    if (this.isActive) this.toPreview({ type: "updated", by: data?.by ?? "someone" });
  }

  private onBridgeMessage(event: MessageEvent): void {
    const msg = event.data;
    if (!msg?.type || !this.previewWindow || event.source !== this.previewWindow) return;
    switch (msg.type) {
      case "bridgeReady":
        this.bridgeReady = true;
        for (const queued of this.queue.splice(0)) this.previewWindow.postMessage(queued, "*");
        break;
      case "request":
        // The server checks the item editor's permission on each of these.
        if (ASKED.has(msg.packet)) sendRequest({ type: msg.packet, data: msg.data ?? null });
        break;
      case "editorClosed":
        this.close();
        break;
    }
  }
}

const itemPreview = new ItemPreview();
export default itemPreview;

import { getCameraX, getCameraY } from "./renderer.js";
import Cache from "./cache.js";
import { createNPC, deleteNPC } from "./npc.js";
import { walkOf } from "./npcwalking.ts";
import { config } from "../web/global.js";
import { eventToWorld } from "./worldzoom.js";
import { showNotification } from "./notifications.js";

const cache = Cache.getInstance();

const NPC_HIT_W = 32;
const NPC_HIT_H = 48;

/** The size the editor window opens at, where the screen allows. */
const EDITOR_WIDTH = 1120;
const EDITOR_HEIGHT = 820;

/** Appearance and sound columns, kept together so an in-flight edit can be preserved across a refresh. */
const SPRITE_KEYS = [
  "sprite_type", "sprite_body", "sprite_head", "sprite_helmet", "sprite_shoulderguards",
  "sprite_neck", "sprite_hands", "sprite_chest", "sprite_feet", "sprite_legs", "sprite_weapon",
  "sprite_off_hand_weapon", "sprite_belt", "sprite_cape", "sprite_wristguards",
  "sound_npc", "sound", "sound_radius",
];
/** What a sound NPC plays and how far, as the editor sends it: shown and heard in the world at once. */
const SOUND_KEYS = ["sound_npc", "sound", "sound_radius"];

class NpcEditor {
  public isActive: boolean = false;
  private selectedNpc: any = null;
  private npcs: any[] = [];
  private availableParticles: string[] = [];
  private availableQuests: Array<{ id: number; name: string }> = [];
  private availableSprites: { spriteSheets: Record<string, any>; icons: any[] } = { spriteSheets: {}, icons: [] };
  /** The items there are (name, icon, quality, sell price), for picking what a vendor stocks. */
  private availableItems: any[] = [];
  /** The professions an NPC can train, with the names of their ranks. */
  private availableProfessions: any[] = [];
  /** The audio files of the asset server (its /audios list), for picking what a sound NPC plays. */
  private availableSounds: string[] = [];
  private selectedParticles: string[] = [];
  private isDirty: boolean = false;
  private hasPendingNew: boolean = false;
  private createInFlight: boolean = false;
  private pendingSelectId: number | null = null;

  // Drag state
  private draggingNpc: any = null;
  private dragStarted: boolean = false;
  private dragOffsetX: number = 0;
  private dragOffsetY: number = 0;
  private dragStartX: number = 0;
  private dragStartY: number = 0;

  // Undo/Redo state
  private positionHistory: Array<{ npcId: number; x: number; y: number }[]> = [];
  private historyIndex: number = -1;

  // Track last saved NPC
  private lastSavedNpcId: number | null = null;

  // Bound handlers
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundKeyDown: (e: KeyboardEvent) => void;

  // External window
  private editorWindow: Window | null = null;
  private bridgeReady: boolean = false;
  private messageQueue: any[] = [];
  private windowCloseInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.boundMouseDown = this.onMouseDown.bind(this);
    this.boundMouseMove = this.onMouseMove.bind(this);
    this.boundMouseUp = this.onMouseUp.bind(this);
    this.boundKeyDown = this.onKeyDown.bind(this);
    window.addEventListener('message', this.onBridgeMessage.bind(this));
  }

  public toggle() {
    if (this.isActive) {
      this.closeEditor();
    } else {
      this.openEditor();
    }
  }

  /** Opens the editor on an NPC, or shows that NPC in the editor when it is open already. */
  public open(id: number) {
    if (this.isActive) {
      this.selectLiveNpc(id);
      this.editorWindow?.focus();
      return;
    }
    this.openEditor();
    if (!this.isActive) showNotification("Your browser blocked the NPC Editor. Allow pop-ups for this site, then try again.", true, false);
    // shown once the map's NPCs, asked for as the editor opened, are here
    else this.pendingSelectId = id;
  }

  public refresh() {
    if (!this.isActive) return;
    this.npcs = [];
    this.selectedNpc = null;
    this.loadNpcs();
    this.loadParticleOptions();
    this.sendToEditor({ type: 'npcListUpdate', npcs: [] });
  }

  // ===== External window management =====

  private openEditor() {
    this.isActive = true;

    const url = window.location.origin + '/npc-editor';
    const area = window.screen as Screen & { availLeft?: number; availTop?: number };
    const width = Math.min(EDITOR_WIDTH, area.availWidth - 40);
    const height = Math.min(EDITOR_HEIGHT, area.availHeight - 80);
    const left = (area.availLeft ?? 0) + Math.max(0, area.availWidth - width - 24);
    const top = (area.availTop ?? 0) + Math.max(0, Math.round((area.availHeight - height) / 2));
    this.editorWindow = window.open(url, 'NpcEditor',
      `width=${width},height=${height},left=${left},top=${top},location=no,toolbar=no,menubar=no,status=no`);

    if (!this.editorWindow) {
      this.isActive = false;
      return;
    }

    this.windowCloseInterval = setInterval(() => {
      if (this.editorWindow && this.editorWindow.closed) {
        this.onWindowClosed();
      }
    }, 500);

    document.addEventListener("mousedown", this.boundMouseDown, { capture: true });
    document.addEventListener("mousemove", this.boundMouseMove);
    document.addEventListener("mouseup", this.boundMouseUp);
    document.addEventListener("keydown", this.boundKeyDown);

    this.selectedNpc = null;
    this.isDirty = false;
    // The list of the last time may be another map's. One placed and never saved is kept.
    this.npcs = this.npcs.filter((npc) => npc.id === null);
    this.pendingSelectId = null;

    this.loadNpcs();
    this.loadParticleOptions();
    void this.loadSoundOptions();
  }

  /** The asset server's audio files, asked for each time the editor opens (one added since is then offered too). */
  private async loadSoundOptions() {
    try {
      const res = await fetch(`${config.ASSET_SERVER_URL}/audios`);
      if (!res.ok) return;
      const body = await res.json();
      this.availableSounds = (Array.isArray(body?.audio) ? body.audio : [])
        .map((entry: any) => String(entry?.name ?? ""))
        .filter((name: string) => name);
      this.sendToEditor({ type: 'npcListUpdate', npcs: this.npcs, sounds: this.availableSounds });
    } catch {
      // No list: the editor offers no audio to pick, and says so where it has none.
    }
  }

  private closeEditor() {
    this.isActive = false;

    this.stopDrag();
    document.removeEventListener("mousedown", this.boundMouseDown, { capture: true });
    document.removeEventListener("mousemove", this.boundMouseMove);
    document.removeEventListener("mouseup", this.boundMouseUp);
    document.removeEventListener("keydown", this.boundKeyDown);

    if (this.editorWindow && !this.editorWindow.closed) {
      this.editorWindow.postMessage({ type: 'close' }, '*');
      this.editorWindow.close();
    }
    this.editorWindow = null;
    this.bridgeReady = false;
    this.messageQueue = [];
    if (this.windowCloseInterval) {
      clearInterval(this.windowCloseInterval);
      this.windowCloseInterval = null;
    }
  }

  private onWindowClosed() {
    if (this.windowCloseInterval) {
      clearInterval(this.windowCloseInterval);
      this.windowCloseInterval = null;
    }
    this.editorWindow = null;
    this.bridgeReady = false;
    this.messageQueue = [];
    this.isActive = false;
    this.stopDrag();
    document.removeEventListener("mousedown", this.boundMouseDown, { capture: true });
    document.removeEventListener("mousemove", this.boundMouseMove);
    document.removeEventListener("mouseup", this.boundMouseUp);
    document.removeEventListener("keydown", this.boundKeyDown);
  }

  /** The map the NPCs are on, with its zones: the editor groups its list by them. */
  private place(): any {
    const map: any = (window as any).mapData;
    return map ? { map: String(map.name ?? "").replace(".json", ""), name: map.title || undefined, tile: [map.tilewidth || 16, map.tileheight || 16], zones: Array.isArray(map.zones) ? map.zones : [] } : null;
  }

  private sendToEditor(msg: any) {
    if (msg.type === "init" || msg.type === "npcListUpdate") msg = { ...msg, place: this.place() };
    if (this.bridgeReady && this.editorWindow) {
      this.editorWindow.postMessage(msg, '*');
    } else {
      this.messageQueue.push(msg);
    }
  }

  private markBridgeReady() {
    if (!this.bridgeReady) {
      this.bridgeReady = true;
      while (this.messageQueue.length > 0) {
        this.editorWindow!.postMessage(this.messageQueue.shift()!, '*');
      }
    }
  }

  private withAssetUrls<T>(value: T): T {
    if (typeof value === "string") {
      return (value.startsWith("/") ? `${config.ASSET_SERVER_URL}${value}` : value) as unknown as T;
    }
    if (Array.isArray(value)) return value.map((v) => this.withAssetUrls(v)) as unknown as T;
    if (value && typeof value === "object") {
      const out: any = {};
      for (const [key, entry] of Object.entries(value)) out[key] = this.withAssetUrls(entry);
      return out;
    }
    return value;
  }

  private syncToBridge() {
    this.sendToEditor({
      type: 'init',
      npcs: this.npcs,
      particles: this.availableParticles,
      quests: this.availableQuests,
      spriteSheets: this.withAssetUrls(this.availableSprites.spriteSheets),
      icons: this.withAssetUrls(this.availableSprites.icons),
      items: this.availableItems,
      professions: this.availableProfessions,
      sounds: this.availableSounds,
      selectedParticles: this.selectedParticles,
      selectedNpc: this.selectedNpc,
      selectedNpcId: this.selectedNpc ? this.selectedNpc.id : null,
      isDirty: this.isDirty,
    });
  }

  private onBridgeMessage(e: MessageEvent) {
    if (!this.editorWindow || e.source !== this.editorWindow) return;
    this.markBridgeReady();

    const msg = e.data;
    if (msg.type === 'bridgeReady') {
      this.syncToBridge();
      return;
    }

    switch (msg.type) {
      case 'selectNpc': {
        const npc = this.npcs.find(function (n) { return n.id === msg.id; });
        if (npc) this.selectNpc(npc);
        break;
      }
      case 'fieldUpdate': {
        if (msg.npc) {
          const liveNpc = cache.npcs.find(function (n) { return n.id === msg.npc.id; });
          if (liveNpc) {
            liveNpc.hidden = msg.npc.hidden;
            for (const key of SOUND_KEYS) if (msg.npc[key] !== undefined) liveNpc[key] = msg.npc[key];
            // A path being made is walked at once, from its start.
            if (msg.npc.walk !== undefined && JSON.stringify(msg.npc.walk) !== JSON.stringify(liveNpc.walk ?? null)) {
              liveNpc.walk = walkOf(msg.npc.walk, msg.npc.map);
              liveNpc.walkAnchor = null;
            }
            if (msg.npc.position) {
              liveNpc.position.direction = msg.npc.position.direction;
              if (msg.moved && Number.isFinite(msg.npc.position.x) && Number.isFinite(msg.npc.position.y)) {
                liveNpc.position.x = msg.npc.position.x;
                liveNpc.position.y = msg.npc.position.y;
              }
            }
          }
          const npcIdx = this.npcs.findIndex(function (n) { return n.id === msg.npc.id; });
          if (npcIdx >= 0) {
            Object.assign(this.npcs[npcIdx], msg.npc);
          }
          if (this.selectedNpc && this.selectedNpc.id === msg.npc.id && this.selectedNpc !== this.npcs[npcIdx]) {
            Object.assign(this.selectedNpc, msg.npc);
          }
          this.isDirty = true;
        }
        break;
      }
      case 'saveNpc':
        this.handleBridgeSave(msg.npc);
        break;
      case 'bringNpc':
        this.bringToPlayer(msg.id);
        break;
      case 'addWalkPoint': {
        const me: any = Array.from(cache.players as Iterable<any>).find((p) => p.id === (window as any).cachedPlayerId);
        if (me?.position) this.sendToEditor({ type: 'walkPoint', to: msg.to, face: String(me.position.direction ?? me.direction ?? ''), x: Math.round(me.position.x), y: Math.round(me.position.y), map: String((window as any).mapData?.name ?? '').replace('.json', '') });
        break;
      }
      case 'createNpc':
        this.createNewNpc();
        break;
      case 'deleteNpc':
        this.handleBridgeDelete(msg.id);
        break;
      case 'editorClosed':
        if (this.windowCloseInterval) clearInterval(this.windowCloseInterval);
        this.windowCloseInterval = null;
        this.editorWindow = null;
        this.bridgeReady = false;
        this.messageQueue = [];
        this.isActive = false;
        this.stopDrag();
        document.removeEventListener("mousedown", this.boundMouseDown, { capture: true });
        document.removeEventListener("mousemove", this.boundMouseMove);
        document.removeEventListener("mouseup", this.boundMouseUp);
        document.removeEventListener("keydown", this.boundKeyDown);
        break;
    }
  }

  private handleBridgeSave(npcData: any) {
    if (!npcData) return;

    // Select the NPC if it's the one being saved
    if (this.selectedNpc && this.selectedNpc.id === npcData.id) {
      // Update selected NPC with saved data
      Object.assign(this.selectedNpc, npcData);
    } else if (npcData.id !== null) {
      const npc = this.npcs.find(function (n) { return n.id === npcData.id; });
      if (npc) this.selectNpc(npc);
    }

    this.lastSavedNpcId = npcData.id;

    const sendRequest = (window as any).sendRequest;
    if (npcData.id === null) {
      // Prevent duplicate ADD_NPC requests while the server assigns an id
      if (this.createInFlight) return;
      this.createInFlight = true;
      sendRequest({ type: "ADD_NPC", data: npcData });
    } else {
      sendRequest({ type: "SAVE_NPC", data: npcData });
    }

    // Update editor NPC array
    const npcIndex = this.npcs.findIndex(function (n) { return n.id === npcData.id; });
    if (npcIndex >= 0) {
      Object.assign(this.npcs[npcIndex], npcData);
    }

    const liveNpc = cache.npcs.find(function (n) { return n.id === npcData.id; });
    if (liveNpc && npcData.position) {
      liveNpc.position = Object.assign({}, liveNpc.position, npcData.position);
    }

    this.isDirty = false;
  }

  private bringToPlayer(id: any) {
    const me: any = Array.from(cache.players as Iterable<any>).find((p) => p.id === (window as any).cachedPlayerId);
    if (!me?.position) return;
    const x = Math.round(me.position.x), y = Math.round(me.position.y);

    const liveNpc = cache.npcs.find((n: any) => n.id === id);
    if (liveNpc?.position) {
      liveNpc.position.x = x;
      liveNpc.position.y = y;
    }
    const dataIdx = this.npcs.findIndex((n) => n.id === id);
    if (dataIdx >= 0) {
      this.npcs[dataIdx] = { ...this.npcs[dataIdx], position: { ...this.npcs[dataIdx].position, x, y } };
    }
    if (this.selectedNpc && this.selectedNpc.id === id) {
      this.selectedNpc.position = { ...this.selectedNpc.position, x, y };
    }
    this.markDirty();
    this.savePositionHistory();
    this.sendToEditor({ type: 'positionUpdate', id, x, y });
    this.sendToEditor({ type: 'npcListUpdate', npcs: this.npcs });
  }

  private handleBridgeDelete(id: any) {
    if (id === null) {
      // Unsaved NPC
      if (this.selectedNpc) {
        this.npcs = this.npcs.filter((n: any) => n !== this.selectedNpc);
        deleteNPC(this.selectedNpc);
        this.selectedNpc = null;
        this.hasPendingNew = false;
        this.createInFlight = false;
      }
    } else {
      const sendRequest = (window as any).sendRequest;
      if (sendRequest) sendRequest({ type: "DELETE_NPC", data: { id: id } });
    }
    this.sendToEditor({ type: 'npcListUpdate', npcs: this.npcs });
  }

  // ===== Canvas interaction (NPC dragging) =====

  private screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    // the world zoom's projection (worldzoom.ts)
    const at = eventToWorld({ clientX, clientY });
    return { x: Math.floor(at.x), y: Math.floor(at.y) };
  }

  private findNpcAtWorld(wx: number, wy: number): { live: any; data: any } | null {
    for (const liveNpc of cache.npcs) {
      if (liveNpc.away) continue;
      const nx = liveNpc.position?.x ?? 0;
      const ny = liveNpc.position?.y ?? 0;

      if (wx >= nx - NPC_HIT_W / 2 && wx <= nx + NPC_HIT_W / 2 && wy >= ny - NPC_HIT_H / 2 && wy <= ny + NPC_HIT_H / 2) {
        const data = this.npcs.find((n) => n.id === liveNpc.id) ?? null;
        return { live: liveNpc, data };
      }

      if (liveNpc.hidden) {
        const centerX = nx + 16;
        const centerY = ny + 24;
        const squareSize = 16;
        if (wx >= centerX - squareSize / 2 && wx <= centerX + squareSize / 2 &&
            wy >= centerY - squareSize / 2 && wy <= centerY + squareSize / 2) {
          const data = this.npcs.find((n) => n.id === liveNpc.id) ?? null;
          return { live: liveNpc, data };
        }
      }
    }
    return null;
  }

  private onMouseDown(e: MouseEvent) {
    if (!this.isActive) return;
    if ((e.target as HTMLElement).closest(".ne-floating-panel, .ne-modal")) return;

    const { x: wx, y: wy } = this.screenToWorld(e.clientX, e.clientY);
    const hit = this.findNpcAtWorld(wx, wy);
    if (!hit) return;

    e.stopPropagation();
    this.draggingNpc = hit.live;
    this.dragStarted = false;
    this.dragStartX = wx;
    this.dragStartY = wy;
    this.dragOffsetX = wx - (hit.live.position?.x ?? 0);
    this.dragOffsetY = wy - (hit.live.position?.y ?? 0);
    document.body.style.cursor = "grabbing";

    this.savePositionHistory();
  }

  private onMouseMove(e: MouseEvent) {
    const { x: wx, y: wy } = this.screenToWorld(e.clientX, e.clientY);

    if (this.draggingNpc) {
      const dx = wx - this.dragStartX;
      const dy = wy - this.dragStartY;
      if (!this.dragStarted && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
        this.dragStarted = true;
        if (this.selectedNpc?.id !== this.draggingNpc.id) this.selectLiveNpc(this.draggingNpc.id);
      }
      if (this.dragStarted) {
        const newX = wx - this.dragOffsetX;
        const newY = wy - this.dragOffsetY;

        this.draggingNpc.position.x = newX;
        this.draggingNpc.position.y = newY;

        if (this.selectedNpc?.id === this.draggingNpc.id) {
          this.sendToEditor({ type: 'positionUpdate', id: this.draggingNpc.id, x: Math.round(newX), y: Math.round(newY) });
        }
      }
    } else {
      const hit = this.findNpcAtWorld(wx, wy);
      document.body.style.cursor = hit ? "grab" : "default";
    }
  }

  private onMouseUp(e: MouseEvent) {
    if (!this.draggingNpc) return;

    if (!this.dragStarted) {
      this.selectLiveNpc(this.draggingNpc.id);
      this.stopDrag();
      return;
    }

    const { x: wx, y: wy } = this.screenToWorld(e.clientX, e.clientY);
    const finalX = wx - this.dragOffsetX;
    const finalY = wy - this.dragOffsetY;
    const id = this.draggingNpc.id;

    const dataIdx = this.npcs.findIndex((n) => n.id === id);
    if (dataIdx >= 0) {
      this.npcs[dataIdx] = {
        ...this.npcs[dataIdx],
        position: { ...this.npcs[dataIdx].position, x: finalX, y: finalY },
      };
      if (this.selectedNpc?.id === id) {
        this.selectedNpc.position.x = finalX;
        this.selectedNpc.position.y = finalY;
      }
      this.markDirty();
      this.savePositionHistory();
    } else {
      this.pendingSelectId = id;
      this.loadNpcs();
    }

    this.sendToEditor({ type: 'npcListUpdate', npcs: this.npcs });
    this.stopDrag();
  }

  private onKeyDown(e: KeyboardEvent) {
    if (e.ctrlKey && e.key === "s") {
      e.preventDefault();
    } else if (e.ctrlKey && (e.key === "z" || e.key === "Z")) {
      e.preventDefault();
      this.undo();
    } else if (e.ctrlKey && (e.key === "y" || e.key === "Y")) {
      e.preventDefault();
      this.redo();
    }
  }

  private stopDrag() {
    this.draggingNpc = null;
    this.dragStarted = false;
    document.body.style.cursor = "";
  }

  // ===== Undo/Redo =====

  private savePositionHistory() {
    const snapshot = cache.npcs.map((npc: any) => ({
      npcId: npc.id,
      x: npc.position.x,
      y: npc.position.y,
    }));
    this.positionHistory = this.positionHistory.slice(0, this.historyIndex + 1);
    this.positionHistory.push(snapshot);
    this.historyIndex++;
    if (this.positionHistory.length > 50) {
      this.positionHistory.shift();
      this.historyIndex--;
    }
  }

  private undo() {
    if (this.historyIndex <= 0) return;
    this.historyIndex--;
    const snapshot = this.positionHistory[this.historyIndex];
    this.applyPositionSnapshot(snapshot);
    this.sendToEditor({ type: 'npcListUpdate', npcs: this.npcs });
  }

  private redo() {
    if (this.historyIndex >= this.positionHistory.length - 1) return;
    this.historyIndex++;
    const snapshot = this.positionHistory[this.historyIndex];
    this.applyPositionSnapshot(snapshot);
    this.sendToEditor({ type: 'npcListUpdate', npcs: this.npcs });
  }

  private applyPositionSnapshot(snapshot: Array<{ npcId: number; x: number; y: number }>) {
    for (const entry of snapshot) {
      const liveNpc = cache.npcs.find((n: any) => n.id === entry.npcId);
      if (liveNpc) {
        liveNpc.position.x = entry.x;
        liveNpc.position.y = entry.y;
      }
      const dataIdx = this.npcs.findIndex((n: any) => n.id === entry.npcId);
      if (dataIdx >= 0) {
        this.npcs[dataIdx].position.x = entry.x;
        this.npcs[dataIdx].position.y = entry.y;
      }
    }
  }

  // ===== NPC selection =====

  /** Select an NPC picked in the world; loads the list first if it isn't in it yet. */
  private selectLiveNpc(id: number) {
    const editorNpc = this.npcs.find((n) => n.id === id);
    if (editorNpc) {
      this.selectNpc(editorNpc);
    } else {
      this.pendingSelectId = id;
      this.loadNpcs();
    }
  }

  private selectNpc(npc: any) {
    this.selectedNpc = npc;
    this.isDirty = false;
    this.selectedParticles = npc.particles || [];
    this.sendToEditor({
      type: 'npcSelectUpdate',
      npc: npc,
      quests: this.availableQuests,
      spriteSheets: this.withAssetUrls(this.availableSprites.spriteSheets),
      icons: this.withAssetUrls(this.availableSprites.icons),
      sounds: this.availableSounds,
    });
  }

  private markDirty() {
    this.isDirty = true;
  }

  // ===== Server communication =====

  private loadNpcs() {
    const sendRequest = (window as any).sendRequest;
    if (sendRequest) sendRequest({ type: "LIST_NPCS", data: null });
  }

  private loadParticleOptions() {
    const sendRequest = (window as any).sendRequest;
    if (sendRequest) sendRequest({ type: "LIST_PARTICLES", data: null });
  }

  private createNewNpc() {
    if (this.hasPendingNew) return;

    const spawnX = getCameraX();
    const spawnY = getCameraY();
    const tempNpc = {
      id: null,
      map: "",
      position: { x: spawnX, y: spawnY, direction: "down" },
      hidden: false,
      quest_giver: false,
      dialog: null,
      gossip: null,
      script: null,
      particles: [],
      questsGiven: [],
      questsEnded: [],
      vendor_items: [],
      innkeeper: false,
      auctioneer: false,
      trainer_profession: null,
      trainer_ranks: null,
      sound_npc: false,
      sound: null,
      sound_radius: 0,
      sprite_type: "none",
      sprite_body: null, sprite_head: null, sprite_helmet: null,
      sprite_shoulderguards: null, sprite_neck: null, sprite_hands: null,
      sprite_chest: null, sprite_feet: null, sprite_legs: null, sprite_weapon: null,
      sprite_off_hand_weapon: null, sprite_belt: null, sprite_cape: null, sprite_wristguards: null,
      name: null,
      subname: null,
    };

    this.hasPendingNew = true;
    this.npcs.unshift(tempNpc);

    createNPC({
      id: null,
      location: { x: spawnX, y: spawnY, direction: "down" },
      dialog: "",
      gossip: null,
      hidden: false,
      particles: [],
      script: null,
      map: "",
      position: { x: spawnX, y: spawnY, direction: "down" },
      last_updated: null,
      sprite_type: "none",
      spriteLayers: null,
      name: null,
    });

    this.selectNpc(tempNpc);
    this.sendToEditor({ type: 'npcListUpdate', npcs: this.npcs });
  }

  // ===== Public methods called from socket =====

  private sortNpcs() {
    this.npcs.sort(function (a, b) {
      if (a.id === null) return -1;
      if (b.id === null) return 1;
      return a.id - b.id;
    });
  }

  public setNpcs(npcs: any[], quests?: any, assets?: any) {
    if (Array.isArray(quests)) {
      this.availableQuests = quests
        .filter((q: any) => q && q.id !== undefined && q.id !== null)
        .map((q: any) => ({ id: Number(q.id), name: String(q.name ?? ("Quest #" + q.id)) }));
    }
    if (assets && typeof assets === "object") {
      if (assets.spriteSheets && typeof assets.spriteSheets === "object") {
        this.availableSprites.spriteSheets = assets.spriteSheets;
      }
      if (Array.isArray(assets.icons)) {
        this.availableSprites.icons = assets.icons;
      }
      if (Array.isArray(assets.items)) {
        this.availableItems = assets.items;
      }
      if (Array.isArray(assets.professions)) {
        this.availableProfessions = assets.professions;
      }
    }
    // Merge with existing to preserve unsaved edits
    for (const newNpc of npcs) {
      const existingIdx = this.npcs.findIndex(function (n) { return n.id === newNpc.id; });
      if (existingIdx >= 0) {
        const existing = this.npcs[existingIdx];
        // Only preserve unsaved work if dirty and this is the selected NPC.
        if (this.isDirty && this.selectedNpc && this.selectedNpc.id === newNpc.id) {
          if (existing.position) {
            newNpc.position = { ...newNpc.position, x: existing.position.x, y: existing.position.y };
          }
          // Appearance edits are unsaved too: a refresh must not revert them.
          for (const key of SPRITE_KEYS) newNpc[key] = existing[key];
        }
        // Mutate in place so selectedNpc keeps pointing at the live row.
        Object.assign(existing, newNpc);
      } else {
        this.npcs.push(newNpc);
      }
    }

    this.sortNpcs();
    this.sendToEditor({
      type: 'npcListUpdate',
      npcs: this.npcs,
      quests: this.availableQuests,
      spriteSheets: this.withAssetUrls(this.availableSprites.spriteSheets),
      icons: this.withAssetUrls(this.availableSprites.icons),
      items: this.availableItems,
      professions: this.availableProfessions,
      sounds: this.availableSounds,
    });

    if (this.pendingSelectId !== null) {
      const pending = this.npcs.find((n: any) => n.id === this.pendingSelectId);
      if (pending) this.selectNpc(pending);
      this.pendingSelectId = null;
    }
  }

  public setParticleOptions(particles: any[]) {
    this.availableParticles = Array.isArray(particles)
      ? particles.map((p: any) => typeof p === 'string' ? p : (p.name || ''))
      : [];
    this.sendToEditor({ type: 'particleOptions', particles: this.availableParticles });
  }

  public handleNpcUpdated(npc: any) {
    if (!npc || npc.id == null) return;

    if (this.hasPendingNew && this.lastSavedNpcId === null) {
      const tempSelected = !!this.selectedNpc && this.selectedNpc.id === null;
      const tempIdx = this.npcs.findIndex(function (n) { return n.id === null; });
      if (tempIdx >= 0) {
        Object.assign(this.npcs[tempIdx], npc);
      }
      if (tempSelected) {
        Object.assign(this.selectedNpc, npc);
        this.selectNpc(this.selectedNpc);
      }
      this.hasPendingNew = false;
      this.createInFlight = false;
      this.lastSavedNpcId = npc.id;
      this.sortNpcs();
      this.sendToEditor({ type: 'npcListUpdate', npcs: this.npcs });
      return;
    }

    const existingIdx = this.npcs.findIndex(function (n) { return n.id === npc.id; });
    if (existingIdx >= 0) {
      Object.assign(this.npcs[existingIdx], npc);
    }

    this.sortNpcs();
    this.sendToEditor({ type: 'npcListUpdate', npcs: this.npcs });
  }

  public handleNpcRemoved(id: number) {
    this.npcs = this.npcs.filter(function (n) { return n.id !== id; });
    if (this.selectedNpc && this.selectedNpc.id === id) {
      this.selectedNpc = null;
    }
    this.sendToEditor({ type: 'npcListUpdate', npcs: this.npcs });
  }
}

const npcEditor = new NpcEditor();
(window as any).npcEditor = npcEditor;
export default npcEditor;

(() => {
    interface StartArea {
        name: string;
        assetServerUrl: string;
        width: number;
        height: number;
        tilewidth: number;
        tileheight: number;
        tilesets: any[];
        spawnX: number;
        spawnY: number;
        version?: string;
    }
    interface Geometry { ox: number; oy: number; w: number; h: number; panX: number; panY: number; k: number }

    const VIEW_MIN = [512, 512];
    const VIEW_MAX = [2560, 1440];
    /** The drift: a figure eight through the spawn, these many tiles out each way, once round in PAN_PERIOD_MS. */
    const PAN_TILES_X = 24;
    const PAN_TILES_Y = 12;
    const PAN_PERIOD_MS = 100000;
    /** Points on the figure eight the animation runs straight between. */
    const PAN_STEPS = 360;
    const BLUR = 8;
    const CACHE_NAME = 'start-area-v1';
    /** Part of the cache key: raise it when the picture is made differently, so old ones are not shown. */
    const PICTURE_BUILD = 3;

    const normalizeHost = (host: string): string => (host === 'localhost' ? '127.0.0.1' : host);

    async function readStartArea(serverId: string): Promise<StartArea | null> {
        const list = await fetch('/api/gateway/servers', { cache: 'no-store' });
        if (!list.ok) return null;
        const server = ((await list.json())?.servers || []).find((s: any) => s.id === serverId);
        if (!server) return null;
        const protocol = server.useSSL ? 'https' : 'http';
        const response = await fetch(`${protocol}://${normalizeHost(server.publicHost)}:${server.port}/start-area`, { cache: 'no-store' });
        if (!response.ok) return null;
        const area = await response.json() as StartArea;
        return area?.name && Array.isArray(area.tilesets) && area.tilesets.length ? area : null;
    }

    function geometry(area: StartArea): Geometry {
        const tw = area.tilewidth, th = area.tileheight;
        const panX = PAN_TILES_X * tw, panY = PAN_TILES_Y * th;
        const mapW = area.width * tw, mapH = area.height * th;
        // the screen's size in steps of 128, so a window resized a little makes the same picture
        const fit = (size: number, i: number) => Math.min(VIEW_MAX[i]!, Math.max(VIEW_MIN[i]!, Math.ceil(size / 128) * 128));
        const viewW = fit(Math.max(window.screen?.width || 0, window.innerWidth), 0);
        const viewH = fit(Math.max(window.screen?.height || 0, window.innerHeight), 1);
        const w = Math.min(viewW + 2 * panX, mapW), h = Math.min(viewH + 2 * panY, mapH);
        const ox = Math.min(Math.max(0, Math.round(area.spawnX - w / 2)), mapW - w);
        const oy = Math.min(Math.max(0, Math.round(area.spawnY - h / 2)), mapH - h);
        const k = 0.5;
        return { ox, oy, w, h, panX, panY, k };
    }

    function pictureWorker(): void {
        const HIDDEN = ['collision', 'nopvp', 'no-pvp', 'shadow'];
        const CHUNK_SIZES: Record<number, number> = { 16: 64, 32: 32, 64: 16 };
        // a tileset as the game reads it: PNG bytes, gzip or zlib compressed (pako.inflate takes either), base64
        async function tileset(assetServer: string, ts: any): Promise<ImageBitmap | null> {
            const name = String(ts?.image ?? '').split('/').pop();
            if (!name) return null;
            const response = await fetch(`${assetServer}/tileset?name=${encodeURIComponent(name)}`);
            if (!response.ok) return null;
            const raw = atob((await response.json())?.data ?? '');
            const bytes = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
            const format = bytes[0] === 0x1f && bytes[1] === 0x8b ? 'gzip' : 'deflate';
            const png = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format))).blob();
            return createImageBitmap(new Blob([png], { type: 'image/png' }));
        }
        // blurs a picture with nothing see-through in it: the average of the pixels round each, three times over, is as good as a filter's blur
        function soften(d: Uint8ClampedArray, w: number, h: number, blur: number): void {
            const reach = Math.max(1, Math.round((Math.sqrt(4 * blur * blur + 1) - 1) / 2)), many = reach * 2 + 1;
            const line = new Float32Array(Math.max(w, h));
            const along = (start: number, step: number, long: number) => {
                for (let c = start; c < start + 3; c++) {
                    const at = (p: number) => d[c + Math.min(long - 1, Math.max(0, p)) * step]!;
                    let sum = 0;
                    for (let p = -reach; p <= reach; p++) sum += at(p);
                    for (let p = 0; p < long; p++) { line[p] = sum / many; sum += at(p + reach + 1) - at(p - reach); }
                    for (let p = 0; p < long; p++) d[c + p * step] = line[p]!;
                }
            };
            for (let times = 0; times < 3; times++) {
                for (let y = 0; y < h; y++) along(y * w * 4, 4, w);
                for (let x = 0; x < w; x++) along(x * 4, w * 4, h);
            }
        }
        self.onmessage = async (event: MessageEvent) => {
            try {
                const { area, g, blur } = event.data;
                const tw = area.tilewidth, th = area.tileheight;
                const chunkSize = CHUNK_SIZES[tw] || 32;
                const images = await Promise.all(area.tilesets.map((ts: any) => tileset(area.assetServerUrl, ts).catch(() => null)));
                // every drawable gid, as the game's tile atlas finds it (core/glmap/resources.ts): a later tileset wins
                const tiles: { img: ImageBitmap; sx: number; sy: number; sw: number; sh: number }[] = [];
                area.tilesets.forEach((ts: any, i: number) => {
                    const img = images[i];
                    const cols = Math.floor(Number(ts.imagewidth) / Number(ts.tilewidth));
                    if (!img || !(cols > 0)) return;
                    for (let local = 0; local < Number(ts.tilecount); local++) {
                        tiles[Number(ts.firstgid) + local] = { img, sx: (local % cols) * ts.tilewidth, sy: Math.floor(local / cols) * ts.tileheight, sw: ts.tilewidth, sh: ts.tileheight };
                    }
                });
                if (!tiles.length) throw new Error('no tileset could be read');

                const chunkW = chunkSize * tw, chunkH = chunkSize * th;
                const wanted: { x: number; y: number }[] = [];
                for (let y = Math.floor(g.oy / chunkH); y <= Math.floor((g.oy + g.h - 1) / chunkH); y++) {
                    for (let x = Math.floor(g.ox / chunkW); x <= Math.floor((g.ox + g.w - 1) / chunkW); x++) wanted.push({ x, y });
                }
                const chunks = await Promise.all(wanted.map(({ x, y }) =>
                    fetch(`${area.assetServerUrl}/map-chunk?map=${encodeURIComponent(area.name)}&x=${x}&y=${y}&size=${chunkSize}`)
                        .then((r) => (r.ok ? r.json() : null))
                        .then((data) => ({ x, y, data }))
                        .catch(() => ({ x, y, data: null }))));

                const W = Math.round(g.w * g.k), H = Math.round(g.h * g.k);
                const canvas = new OffscreenCanvas(W, H);
                const c = canvas.getContext('2d')!;
                // the tiles are drawn smaller than they are, so smoothed
                c.imageSmoothingEnabled = true;
                c.imageSmoothingQuality = 'high';
                c.fillStyle = '#05080f';
                c.fillRect(0, 0, W, H);
                for (const { x, y, data } of chunks) {
                    const layers = (Array.isArray(data?.layers) ? data.layers : [])
                        .filter((l: any) => !HIDDEN.some((h) => String(l?.name ?? '').toLowerCase().includes(h)))
                        .sort((a: any, b: any) => Number(a.zIndex) - Number(b.zIndex));
                    // the chunk's cells that fall in the picture
                    const left = x * chunkW - g.ox, top = y * chunkH - g.oy;
                    const c0 = Math.max(0, Math.floor(-left / tw)), c1 = Math.min(chunkSize - 1, Math.floor((g.w - 1 - left) / tw));
                    const r0 = Math.max(0, Math.floor(-top / th)), r1 = Math.min(chunkSize - 1, Math.floor((g.h - 1 - top) / th));
                    for (const layer of layers) {
                        const cells: number[] = Array.isArray(layer.data) ? layer.data : [];
                        const w = Number(layer.width) || chunkSize;
                        for (let r = r0; r <= r1; r++) {
                            for (let col = c0; col <= c1; col++) {
                                const gid = cells[r * w + col];
                                const tile = gid ? tiles[gid] : undefined;
                                if (tile) c.drawImage(tile.img, tile.sx, tile.sy, tile.sw, tile.sh, (left + col * tw) * g.k, (top + r * th) * g.k, tw * g.k, th * g.k);
                            }
                        }
                    }
                }

                if (blur > 0) {
                    const pad = Math.ceil(blur * 3);
                    const wide = new OffscreenCanvas(W + 2 * pad, H + 2 * pad);
                    const e = wide.getContext('2d') as OffscreenCanvasRenderingContext2D;
                    e.imageSmoothingEnabled = false;
                    e.drawImage(canvas, pad, pad);
                    e.drawImage(canvas, 0, 0, W, 1, pad, 0, W, pad);
                    e.drawImage(canvas, 0, H - 1, W, 1, pad, pad + H, W, pad);
                    e.drawImage(wide, pad, 0, 1, H + 2 * pad, 0, 0, pad, H + 2 * pad);
                    e.drawImage(wide, pad + W - 1, 0, 1, H + 2 * pad, pad + W, 0, pad, H + 2 * pad);
                    if (typeof c.filter === 'string') {
                        c.filter = `blur(${blur}px)`;
                        c.drawImage(wide, -pad, -pad);
                        c.filter = 'none';
                    } else {
                        // (Safari's canvas has no filter)
                        const px = e.getImageData(0, 0, wide.width, wide.height);
                        soften(px.data, wide.width, wide.height, blur);
                        c.putImageData(px, -pad, -pad);
                    }
                }
                (self as any).postMessage({ blob: await canvas.convertToBlob({ type: 'image/png' }) });
            } catch (error) {
                (self as any).postMessage({ error: String((error as Error)?.message ?? error) });
            }
        };
    }

    function makePicture(area: StartArea, g: Geometry): Promise<Blob> {
        return new Promise((resolve, reject) => {
            const source = URL.createObjectURL(new Blob([`(${pictureWorker.toString()})()`], { type: 'text/javascript' }));
            const worker = new Worker(source);
            URL.revokeObjectURL(source);
            worker.onmessage = (event) => {
                worker.terminate();
                if (event.data?.blob) resolve(event.data.blob);
                else reject(new Error(event.data?.error || 'the picture could not be made'));
            };
            worker.onerror = (event) => { worker.terminate(); reject(new Error(event.message)); };
            worker.postMessage({ area, g, blur: BLUR * g.k });
        });
    }

    async function openCache(): Promise<Cache | null> {
        try { return 'caches' in window ? await caches.open(CACHE_NAME) : null; } catch { return null; }
    }

    type Prepared = { area: StartArea; g: Geometry; blob: Blob };
    const preparing = new Map<string, Promise<Prepared | null>>();

    function prepare(serverId: string | null | undefined): Promise<Prepared | null> {
        if (!serverId) return Promise.resolve(null);
        let job = preparing.get(serverId);
        if (!job) {
            job = (async (): Promise<Prepared | null> => {
                const area = await readStartArea(serverId);
                if (!area) return null;
                const g = geometry(area);
                const key = `${location.origin}/__start-area?${new URLSearchParams({
                    server: serverId, map: area.name, version: area.version ?? '', x: String(g.ox), y: String(g.oy),
                    w: String(g.w), h: String(g.h), k: String(g.k), blur: String(BLUR), tile: String(area.tilewidth), build: String(PICTURE_BUILD),
                })}`;
                const cache = await openCache();
                const kept = await cache?.match(key).catch(() => undefined);
                if (kept) return { area, g, blob: await kept.blob() };
                const blob = await makePicture(area, g);
                if (cache) {
                    try {
                        for (const old of await cache.keys()) {
                            if (new URL(old.url).searchParams.get('server') === serverId) await cache.delete(old);
                        }
                        await cache.put(key, new Response(blob, { headers: { 'Content-Type': 'image/png' } }));
                    } catch { /* not kept: made again next time */ }
                }
                return { area, g, blob };
            })().catch(() => null);
            preparing.set(serverId, job);
            // a failure is tried again on the next call
            void job.then((done) => { if (!done) preparing.delete(serverId); });
        }
        return job;
    }
    (window as any).startAreaPrepare = prepare;

    // The character page: the picture, panning.
    const picture = document.getElementById('start-area') as HTMLImageElement | null;
    if (!picture) return;

    void (async () => {
        const ready = await prepare(localStorage.getItem('selectedServerId'));
        if (!ready) return;
        const { area, g, blob } = ready;
        picture.src = URL.createObjectURL(blob);
        // decoded before it shows, so it does not appear half drawn; decode() can refuse (a hidden tab), then the load does
        await picture.decode().catch(() => new Promise<void>((done) => {
            if (picture.complete) { done(); return; }
            picture.addEventListener('load', () => done(), { once: true });
            picture.addEventListener('error', () => done(), { once: true });
        }));
        if (!picture.naturalWidth) return;

        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let animation: Animation | null = null;
        const run = () => {
            const vw = window.innerWidth, vh = window.innerHeight;
            // scaled up only when the window is wider or taller than the view the picture was made for
            const s = Math.max(1, vw / Math.max(1, g.w - 2 * g.panX), vh / Math.max(1, g.h - 2 * g.panY));
            const at = (t: number): string => {
                const angle = t * Math.PI * 2;
                const cx = area.spawnX - g.ox + Math.sin(angle) * g.panX;
                const cy = area.spawnY - g.oy + Math.sin(angle * 2) * g.panY;
                const tx = Math.min(0, Math.max(vw - g.w * s, vw / 2 - cx * s));
                const ty = Math.min(0, Math.max(vh - g.h * s, vh / 2 - cy * s));
                return `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${s / g.k})`;
            };
            const elapsed = Number(animation?.currentTime ?? 0);
            animation?.cancel();
            if (still) { picture.style.transform = at(0); return; }
            const frames: Keyframe[] = [];
            for (let i = 0; i <= PAN_STEPS; i++) frames.push({ transform: at(i / PAN_STEPS) });
            animation = picture.animate(frames, { duration: PAN_PERIOD_MS, iterations: Infinity, easing: 'linear' });
            animation.currentTime = elapsed;
        };
        run();
        let resizing = 0;
        window.addEventListener('resize', () => { window.clearTimeout(resizing); resizing = window.setTimeout(run, 150); });
        picture.classList.add('shown');
    })();
})();

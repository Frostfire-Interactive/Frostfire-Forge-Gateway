// Art for the item preview that is not in the game yet: PNG files of this computer, each with a frames file (JSON) of its own if
// it needs one. They are only read, and never leave the window. A file that was picked or dropped in a browser that lets the
// page look at it again is watched, so that saving it in the drawing program shows it here.
import { baseOf } from "./itempreviewmodel.js";

/** A file, and the way to read it again. */
interface Source { file: File; handle: any | null }

export interface OwnArt {
  /** The file's name, which it is known by: adding a file of the same name again replaces it. */
  name: string;
  /** The slot it is worn in, OWN_MOUNT, or "" until one is picked. */
  slot: string;
  /** Its picture, as it was last read. */
  imageUrl: string;
  size: string;
  /** The frames of its own, or null for those the game gives a sheet of its slot. */
  frames: any | null;
  /** Counts its changes: a changed picture is another sheet for all that keep sheets by name. */
  version: number;
  image: Source;
}

/** How often (ms) the files are looked at for a change. */
const LOOK_EVERY = 1000;
/** How long (ms) a replaced picture is kept, for what is still reading it. */
const KEPT_FOR = 10_000;

export class OwnArtFiles {
  readonly list: OwnArt[] = [];
  /** The frames files, by the name of the picture they go with, without its ending. */
  private frames = new Map<string, { source: Source; value: any }>();
  private versions = 0;
  private looking = false;

  constructor(private opts: {
    /** The slot a file of this name goes in, or "". */
    slotOf(name: string): string;
    /** `added`: new in the list, or put in it again. The others were saved again, or got other frames. */
    onChange(changed: OwnArt[], added: boolean): void;
    say(text: string): void;
  }) {
    setInterval(() => void this.look(), LOOK_EVERY);
    document.addEventListener("visibilitychange", () => void this.look());
  }

  find(name: string): OwnArt | undefined {
    return this.list.find((art) => art.name === name);
  }

  remove(name: string): void {
    const at = this.list.findIndex((art) => art.name === name);
    if (at < 0) return;
    this.release(this.list[at]!.imageUrl);
    this.list.splice(at, 1);
    this.frames.delete(baseOf(name));
  }

  /** Asks for files. Must be called from a click. */
  async pick(): Promise<void> {
    const ask = (window as any).showOpenFilePicker;
    if (ask) {
      let handles: any[];
      try {
        handles = await ask.call(window, { multiple: true, types: [{ description: "Sprite sheets and their frames", accept: { "image/png": [".png"], "application/json": [".json"] } }] });
      } catch {
        return; // Closed without picking.
      }
      return this.add(await Promise.all(handles.map(async (handle) => ({ file: await handle.getFile(), handle }))));
    }
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = ".png,.json";
    input.addEventListener("change", () => void this.add([...(input.files ?? [])].map((file) => ({ file, handle: null }))));
    input.click();
  }

  /** Takes what was dropped: files, or a folder with the files in it. */
  async drop(data: DataTransfer): Promise<void> {
    // All are asked for at once: the list is emptied as soon as the drop event is over.
    const asked = [...data.items].filter((item) => item.kind === "file").map((item) => ({ file: item.getAsFile(), handle: (item as any).getAsFileSystemHandle?.() as Promise<any> | undefined }));
    const sources: Source[] = [];
    for (const { file, handle } of asked) {
      const held = await handle?.catch(() => null) ?? null;
      if (held?.kind === "directory") {
        for await (const inside of held.values()) if (inside.kind === "file" && /\.(png|json)$/i.test(inside.name)) sources.push({ file: await inside.getFile(), handle: inside });
      } else if (file) sources.push({ file, handle: held });
    }
    if (sources.length) await this.add(sources);
  }

  private async add(sources: Source[]): Promise<void> {
    const pictures = sources.filter(({ file }) => /\.png$/i.test(file.name)), frames = sources.filter(({ file }) => /\.json$/i.test(file.name));
    if (sources.length > pictures.length + frames.length) this.opts.say("Only PNG pictures and JSON frames files can be shown.");
    const reframed: OwnArt[] = [], added: OwnArt[] = [];
    for (const source of frames) {
      // One picture with one frames file belong together, whatever they are called.
      const base = baseOf(pictures.length === 1 && frames.length === 1 ? pictures[0]!.file.name : source.file.name);
      const value = await this.readFrames(source);
      if (!value) {
        this.opts.say(`${source.file.name} is not a frames file. It needs the size of a frame and the animations.`);
        continue;
      }
      this.frames.set(base, { source, value });
      const art = this.list.find((one) => baseOf(one.name) === base);
      if (art) reframed.push(art);
      else if (!pictures.some(({ file }) => baseOf(file.name) === base)) this.opts.say(`${source.file.name} is used once you add the picture ${base}.png.`);
    }
    for (const source of pictures) {
      const read = await this.readPicture(source.file);
      if (!read) {
        this.opts.say(`${source.file.name} is not a picture that can be read.`);
        continue;
      }
      const known = this.find(source.file.name);
      if (known) this.release(known.imageUrl);
      const art: OwnArt = known ?? { name: source.file.name, slot: this.opts.slotOf(source.file.name), frames: null, version: 0, image: source, ...read };
      Object.assign(art, read, { image: source });
      if (!known) this.list.push(art);
      added.push(art);
    }
    if (reframed.length) this.changed(reframed.filter((art) => !added.includes(art)), false);
    this.changed(added, true);
  }

  private changed(arts: OwnArt[], added: boolean): void {
    if (!arts.length) return;
    for (const art of arts) {
      art.frames = this.frames.get(baseOf(art.name))?.value ?? null;
      art.version = ++this.versions;
    }
    this.opts.onChange(arts, added);
  }

  private async readPicture(file: File): Promise<{ imageUrl: string; size: string } | null> {
    try {
      // A copy, so that the picture shown does not break when the file is saved again.
      const copy = new Blob([await file.arrayBuffer()], { type: "image/png" }), bitmap = await createImageBitmap(copy);
      const size = `${bitmap.width} x ${bitmap.height}`;
      bitmap.close();
      return { imageUrl: URL.createObjectURL(copy), size };
    } catch {
      return null;
    }
  }

  private async readFrames({ file }: Source): Promise<any | null> {
    try {
      const value = JSON.parse(await file.text());
      return value?.frameWidth && value.animations && typeof value.animations === "object" ? value : null;
    } catch {
      return null;
    }
  }

  private release(url: string): void {
    setTimeout(() => URL.revokeObjectURL(url), KEPT_FOR);
  }

  /** The file if it was saved since it was last read. */
  private async savedAgain(source: Source): Promise<File | null> {
    if (!source.handle) return null;
    try {
      const file: File = await source.handle.getFile();
      return file.lastModified !== source.file.lastModified || file.size !== source.file.size ? file : null;
    } catch {
      return null; // Gone, or just being written.
    }
  }

  private async look(): Promise<void> {
    if (this.looking || document.hidden || !this.list.length) return;
    this.looking = true;
    try {
      const again = new Set<OwnArt>();
      for (const art of [...this.list]) {
        const held = this.frames.get(baseOf(art.name)), frames = held && await this.savedAgain(held.source);
        const value = frames ? await this.readFrames({ file: frames, handle: null }) : null;
        // One that cannot be read is looked at again: it may be half written.
        if (held && frames && value) {
          held.source.file = frames;
          held.value = value;
          again.add(art);
        }
        const file = await this.savedAgain(art.image), read = file ? await this.readPicture(file) : null;
        if (file && read) {
          this.release(art.imageUrl);
          Object.assign(art, read);
          art.image.file = file;
          again.add(art);
        }
      }
      this.changed([...again].filter((art) => this.list.includes(art)), false);
    } finally {
      this.looking = false;
    }
  }
}

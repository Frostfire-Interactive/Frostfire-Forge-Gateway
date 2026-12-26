// The tilesets' pictures. One can be thousands of px wide, and a browser lets go of what it made of a large <img>, so that the
// next use of it, even of one tile, holds up a frame while the whole of it is read again. So it is kept ready where there is
// memory for that (map.ts), and what is drawn on a canvas tile by tile is drawn from a copy of those tiles.

/** The same pictures, ready to be drawn from. */
export const tilesetBitmaps = new WeakMap<object, ImageBitmap>();

/** Tiles are copied onto canvases this wide and high. */
const SHEET = 512;

/** Copies of the tiles of a map that were asked for, of one size (px) each canvas. */
export class TileCopies {
  private readonly open = new Map<string, { pen: CanvasRenderingContext2D; taken: number }>();

  /** Copies the tile at (sx, sy) of a tileset's picture: the canvas it is on now, and where. Null when it cannot be. */
  copy(img: CanvasImageSource, sx: number, sy: number, w: number, h: number): { img: HTMLCanvasElement; sx: number; sy: number } | null {
    const cols = Math.floor(SHEET / w), rows = Math.floor(SHEET / h), size = `${w}x${h}`;
    if (!cols || !rows) return null;
    let sheet = this.open.get(size);
    if (!sheet || sheet.taken === cols * rows) {
      const canvas = document.createElement("canvas");
      canvas.width = SHEET;
      canvas.height = SHEET;
      // (kept off the graphics card, which would be sent the whole picture for the first tile)
      const pen = canvas.getContext("2d", { willReadFrequently: true });
      if (!pen) return null;
      this.open.set(size, (sheet = { pen, taken: 0 }));
    }
    const x = (sheet.taken % cols) * w, y = Math.floor(sheet.taken / cols) * h;
    sheet.pen.drawImage(tilesetBitmaps.get(img) ?? img, sx, sy, w, h, x, y, w, h);
    sheet.taken++;
    return { img: sheet.pen.canvas, sx: x, sy: y };
  }
}

import { drawBody, type BodyPart, type ShownBody } from "./bodylook.js";

const live = new WeakMap<object, unknown>();
const ghost = new WeakMap<object, unknown>();

/** The canvas a layer's frame is drawn from (tinted for a ghost), made once by `make` and kept by the frame itself: a
 *  pose's name changes a moment before its frames do, so kept by name it held the last pose's picture. */
export function frameCanvas<C>(frame: object, ghostTint: boolean, make: () => C): C {
  const store = ghostTint ? ghost : live;
  let canvas = store.get(frame) as C | undefined;
  if (canvas === undefined) {
    canvas = make();
    store.set(frame, canvas);
  }
  return canvas;
}

/** Draws a character's layers, each at the frame it is on, with the middle of the frames at (x, y): in the world (player.ts) and in the item preview.
 *  `body`: how buffs change the look of `host`, whose layers they are; `still`: this is a second picture of them (bodylook.ts). */
export function drawLayers(context: CanvasRenderingContext2D, layers: AnimationLayer[], x: number, y: number, { ghostTint = false, lift = 0, body = null, host = layers, still = false }: { ghostTint?: boolean; lift?: number; body?: ShownBody | null; host?: object; still?: boolean } = {}): void {
  const parts: BodyPart[] = [];
  for (const layer of layers) {
    if (layer.frames.length === 0) continue;

    const frame = layer.frames[layer.currentFrame];
    if (!frame || !frame.imageElement?.complete) continue;

    const layerCanvas = frameCanvas(frame, ghostTint, () => {
      const layerCanvas = document.createElement('canvas');
      layerCanvas.width = frame.width;
      layerCanvas.height = frame.height;
      const layerCtx = layerCanvas.getContext('2d');

      if (layerCtx) {

        layerCtx.imageSmoothingEnabled = false;
        layerCtx.clearRect(0, 0, layerCanvas.width, layerCanvas.height);
        layerCtx.drawImage(frame.imageElement, 0, 0);
        if (ghostTint) {
          layerCtx.save();
          layerCtx.globalCompositeOperation = 'source-atop';
          layerCtx.fillStyle = 'rgba(150,195,255,0.55)';
          layerCtx.fillRect(0, 0, layerCanvas.width, layerCanvas.height);
          layerCtx.restore();
        }
      }
      return layerCanvas;
    });
    const offsetX = frame.offset?.x || 0;
    const offsetY = frame.offset?.y || 0;

    // Whole pixels of the art from (x, y), which the caller puts on a pixel of the screen: what is drawn about the same
    // place, the name under them, moves with them.
    const left = Math.round(offsetX - frame.width / 2), top = Math.round(offsetY - frame.height / 2 - lift);
    // (the tint leaves its shape as it is, and its pixels are at hand: those of the tinted one are on the graphics card)
    if (body) parts.push({ image: layerCanvas, x: left, y: top, width: frame.width, height: frame.height, head: layer.type === "head", source: frame.imageElement });
    else context.drawImage(layerCanvas, x + left, y + top);
  }
  if (body) drawBody(context, host, parts, body, x, y, 1, still);
}
